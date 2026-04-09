import os
import re
import io
import shutil
import logging
import subprocess
import uuid
import signal
import threading
import chromadb
from datetime import datetime
from werkzeug.utils import secure_filename
from flask import request_started, request_finished
from werkzeug.exceptions import RequestTimeout

import pymupdf4llm
from marker.converters.pdf import PdfConverter
from marker.models import create_model_dict

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS

import asyncio
from faster_whisper import WhisperModel
import edge_tts

from langchain_ollama import OllamaEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from langchain_core.documents import Document

from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import simpleSplit

from rag import RAGSystem
from md_convertor import Convert2Markdown
from chat_persistence import ChatDatabase

os.environ["TF_ENABLE_ONEDNN_OPTS"] = "0"

# Initialize Flask app
app = Flask(__name__)
CORS(app)

# Configuration
UPLOAD_FOLDER = './tmp'
ALLOWED_EXTENSIONS = {'pdf'}
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500MB max file size
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 300
app.config['PERMANENT_SESSION_LIFETIME'] = 3600  # 1 hour
app.config['TIMEOUT'] = 1800  # 30 minutes for long operations

# Initialize database
chat_db = ChatDatabase(db_path="./chats.db")

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Increase socket timeout for long operations
import socket
socket.setdefaulttimeout(600)  # 10 minutes

# Function to generate PDF
def generate_chat_pdf(messages):
    """Generate PDF from chat history."""
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter

    y = height - 40
    max_width = width - 80

    c.setFont("Helvetica-Bold", 16)
    header_text = "Conversation History"
    text_width = c.stringWidth(header_text, "Helvetica-Bold", 16)
    c.drawString((width - text_width) / 2, height - 40, header_text)

    y -= 30
    c.setFont("Helvetica", 12)

    for msg in messages:
        role = "User" if msg["role"] == "user" else "LLM"
        text = f"{role}: {msg['content']}"

        if msg["role"] == "user":
            y -= 10
            c.setStrokeColorRGB(0, 0, 0)
            c.line(40, y, width - 40, y)
            y -= 20

        wrapped_lines = simpleSplit(text, c._fontname, c._fontsize, max_width)

        for line in wrapped_lines:
            c.drawString(40, y, line)
            y -= 20

            if y < 40:
                c.showPage()
                c.setFont("Helvetica", 12)
                y = height - 40

    c.save()
    buffer.seek(0)
    return buffer

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def get_available_models():
    """Fetches the installed Ollama models."""
    try:
        env = os.environ.copy()
        env["OLLAMA_MODELS"] = r"D:\ollama_models"
        ollama_path = r"D:\Ollama\ollama.exe"

        result = subprocess.run(
            [ollama_path, "list"],
            capture_output=True,
            text=True,
            check=True,
            env=env
        )
 
        models = [
            line.split()[0]
            for line in result.stdout.strip().split("\n")
            if line and "NAME" not in line and "embed" not in line.lower()
        ]
        return models

    except FileNotFoundError:
        logger.error("Ollama executable not found. Check path.")
        return []
    except subprocess.CalledProcessError as e:
        logger.error(f"Error fetching models: {e}")
        return []


def remove_tags(text):
    """Remove thinking tags from response."""
    return re.sub(r"^.*?ground", "", text, flags=re.DOTALL).strip()

# ============ API ENDPOINTS ============

@app.route('/api/health', methods=['GET'])
def health():
    """Health check endpoint."""
    return jsonify({'status': 'ok'})

@app.route('/api/models', methods=['GET'])
def get_models():
    """Get available models (Ollama + providers)."""
    ollama_models = get_available_models()
    providers = ['Sambanova', 'Ollama']
    
    return jsonify({
        'ollama_models': ollama_models,
        'providers': providers,
        'sambanova_models': [
            'DeepSeek-R1-Distill-Llama-70B',
            'DeepSeek-V3-0324',
            'DeepSeek-R1',
            'Qwen3-32B',
            'QwQ-32B'
        ]
    })

@app.route('/api/ensure-chat', methods=['POST'])
def ensure_chat():
    """Ensure a chat exists on the backend. Called by frontend before uploading PDFs."""
    try:
        logger.info("[ensure_chat] 📋 API CALLED")
        data = request.json
        chat_id = data.get('chat_id', '').strip()
        
        if not chat_id:
            logger.error("[ensure_chat] ❌ ERROR: Chat ID is missing from request")
            return jsonify({'error': 'Chat ID is required'}), 400
        
        logger.info(f"[ensure_chat] 🔍 Checking if chat exists: {chat_id[:30]}...")
        
        # Check if chat exists
        existing_chat = chat_db.get_chat(chat_id)
        
        if not existing_chat:
            # Create the chat if it doesn't exist
            logger.info(f"[ensure_chat] 📝 Chat does not exist. Creating new chat...")
            try:
                chat_db.save_chat(
                    chat_id=chat_id,
                    title=data.get('title', 'Untitled Chat'),
                    messages=[]
                )
            except Exception as save_err:
                logger.error(f"[ensure_chat] ❌ Failed to save chat: {str(save_err)}", exc_info=True)
                return jsonify({'error': f'Failed to create chat: {str(save_err)}'}), 500
            
            # Verify it was created
            logger.info("[ensure_chat] ⏳ Verifying creation...")
            verification = chat_db.get_chat(chat_id)
            if verification:
                logger.info(f"[ensure_chat] ✅ Chat created and verified successfully")
            else:
                logger.error(f"[ensure_chat] ❌ CRITICAL: Chat verification failed after creation")
                return jsonify({'error': 'Failed to verify chat creation'}), 500
        else:
            logger.info(f"[ensure_chat] ✅ Chat already exists in database")
        
        logger.info(f"[ensure_chat] ✅ RESPONSE: Success - returning chat_id")
        return jsonify({'success': True, 'chat_id': chat_id, 'message': 'Chat verified/created'})
    
    except Exception as e:
        logger.error(f"[ensure_chat] ❌ EXCEPTION: {str(e)}", exc_info=True)
        return jsonify({'error': str(e), 'type': type(e).__name__}), 500

@app.route('/api/upload-pdf', methods=['POST'])
def upload_pdf():
    """Upload and process a PDF for a specific chat."""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400

        file = request.files['file']
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400

        if not allowed_file(file.filename):
            return jsonify({'error': 'Only PDF files allowed'}), 400

        # Get chat_id and processing mode
        chat_id = request.form.get('chat_id', '').strip()
        processing_mode = request.form.get('processing_mode', 'Simple Processing')
        chunk_size = int(request.form.get('chunk_size', 512))

        if not chat_id:
            return jsonify({'error': 'Chat ID is required'}), 400
        
        logger.info(f"[upload_pdf] Starting PDF upload for chat: {chat_id}")
        
        # Ensure the chat exists on the backend before uploading PDF
        # This is a critical step - the chat MUST exist before we save PDFs
        try:
            logger.info(f"[upload_pdf] Verifying chat exists in database...")
            existing_chat = chat_db.get_chat(chat_id)
            if not existing_chat:
                logger.warning(f"[upload_pdf] Chat {chat_id} does not exist. Creating it now.")
                chat_db.save_chat(
                    chat_id=chat_id,
                    title='Untitled Chat',
                    messages=[]
                )
                # Verify creation
                verification = chat_db.get_chat(chat_id)
                if verification:
                    logger.info(f"[upload_pdf] ✅ Chat {chat_id} created and verified")
                else:
                    logger.error(f"[upload_pdf] ❌ Chat {chat_id} creation verification failed")
                    return jsonify({'error': 'Failed to create chat before PDF upload'}), 500
            else:
                logger.info(f"[upload_pdf] ✅ Chat {chat_id} exists in database")
        except Exception as e:
            logger.error(f"[upload_pdf] ❌ Failed to verify/create chat: {str(e)}", exc_info=True)
            return jsonify({'error': f'Chat verification failed: {str(e)}'}), 500

        # Create unique collection name for this PDF in this chat
        pdf_id = str(uuid.uuid4())
        collection_name = f"chat_{chat_id}_pdf_{pdf_id}".replace('-', '_')

        # Clean up previous uploads
        if os.path.exists(app.config['UPLOAD_FOLDER']):
            shutil.rmtree(app.config['UPLOAD_FOLDER'])
        os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

        # Save uploaded file
        filename = secure_filename(file.filename)
        pdf_path = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(pdf_path)

        logger.info(f"Processing PDF: {filename} with mode: {processing_mode} for chat: {chat_id}")

        # Process PDF with error handling
        try:
            logger.info(f"Starting PDF conversion with {processing_mode}")
            text = ""
            if processing_mode == "Simple Processing":
                logger.info("Using pymupdf4llm for conversion")
                text = pymupdf4llm.to_markdown(pdf_path)
                logger.info(f"Conversion complete, text length: {len(text)}")
            elif processing_mode == "Advanced Processing":
                logger.info("Using Marker for advanced conversion")
                artifact_dict = create_model_dict()
                converter = PdfConverter(artifact_dict=artifact_dict)
                convert2md = Convert2Markdown()
                markdown_path = f"{app.config['UPLOAD_FOLDER']}/{os.path.splitext(filename)[0]}.md"
                convert2md.pdf_to_markdown(marker_converter=converter, input_pdf=pdf_path, output_directory=app.config['UPLOAD_FOLDER'])
                text = convert2md._load_file(markdown_path)
                logger.info(f"Advanced conversion complete, text length: {len(text)}")
            
            if not text or len(text.strip()) == 0:
                return jsonify({'error': 'PDF conversion returned empty text. Try a different processing mode'}), 400
                
        except Exception as e:
            logger.error(f"PDF processing error: {str(e)}", exc_info=True)
            return jsonify({'error': f'PDF processing failed: {str(e)}'}), 500

        # Split into chunks
        try:
            logger.info("Splitting text into chunks")
            text_splitter = RecursiveCharacterTextSplitter(
                chunk_size=chunk_size,
                chunk_overlap=100
            )
            chunks = text_splitter.split_text(text)
            logger.info(f'Total chunks: {len(chunks)}')
            
            if not chunks:
                return jsonify({'error': 'Unable to split PDF into chunks'}), 400

            # Convert to documents
            documents = [Document(page_content=chunk) for chunk in chunks]
            logger.info(f"Created {len(documents)} documents")

            # Create vector database with chat-specific collection
            logger.info("Starting embedding process")
            try:
                vector_db = Chroma.from_documents(
                    documents=documents,
                    embedding=OllamaEmbeddings(model="nomic-embed-text:latest"),
                    collection_name=collection_name,
                    persist_directory="./PDF_ChromaDB",
                )
                logger.info("Embedding process completed successfully")
            except Exception as e:
                logger.error(f"Embedding error: {str(e)}", exc_info=True)
                # Try with smaller batches
                if "connection" in str(e).lower() or "timeout" in str(e).lower():
                    logger.info("Retrying with smaller batch size")
                    from langchain_core.documents import Document as LCDocument
                    embedding = OllamaEmbeddings(model="nomic-embed-text:latest")
                    # Batch process documents
                    for i in range(0, len(documents), 10):
                        batch = documents[i:i+10]
                        logger.info(f"Processing batch {i//10 + 1}/{(len(documents)-1)//10 + 1}")
                        if i == 0:
                            vector_db = Chroma.from_documents(
                                documents=batch,
                                embedding=embedding,
                                collection_name=collection_name,
                                persist_directory="./PDF_ChromaDB",
                            )
                        else:
                            vector_db.add_documents(batch)
                    logger.info("Batch embedding completed")
                else:
                    raise
                    
        except Exception as e:
            logger.error(f"Chunking/Embedding error: {str(e)}", exc_info=True)
            return jsonify({'error': f'Failed to process PDF: {str(e)}'}), 500

        # Save PDF metadata to database
        import PyPDF2
        try:
            with open(pdf_path, 'rb') as pdf_file:
                pdf_reader = PyPDF2.PdfReader(pdf_file)
                pages = len(pdf_reader.pages)
        except:
            pages = len(chunks)

        try:
            logger.info(f"Attempting to save PDF metadata: pdf_id={pdf_id}, chat_id={chat_id}, collection_name={collection_name}")
            chat_db.save_pdf(
                pdf_id=pdf_id,
                chat_id=chat_id,
                name=filename,
                file_path=pdf_path,
                pages=pages,
                collection_name=collection_name
            )
            logger.info(f"Successfully saved PDF metadata for {pdf_id}")
        except Exception as db_error:
            logger.error(f"Failed to save PDF metadata: {str(db_error)}", exc_info=True)
            return jsonify({'error': f'Failed to save PDF to database: {str(db_error)}'}), 500

        return jsonify({
            'success': True,
            'pdf_id': pdf_id,
            'filename': filename,
            'chunks': len(chunks),
            'pages': pages,
            'collection_name': collection_name,
            'message': 'PDF processed successfully'
        })

    except Exception as e:
        logger.error(f"Error uploading PDF: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/chat', methods=['POST'])
def chat():
    """Send a message and get a response using chat-specific PDFs."""
    try:
        data = request.json
        query = data.get('query', '').strip()
        chat_id = data.get('chat_id', '').strip()
        llm_provider = data.get('llm_provider', 'Ollama')
        selected_model = data.get('selected_model', '')
        n_results = int(data.get('n_results', 5))
        api_key = data.get('api_key', '')
        messages = data.get('messages', [])

        if not query:
            return jsonify({'error': 'Query cannot be empty'}), 400

        if not chat_id:
            return jsonify({'error': 'Chat ID is required'}), 400

        logger.info(f"Processing query for chat: {chat_id}")
        
        # Ensure chat exists on backend - if not, create it
        existing_chat = chat_db.get_chat(chat_id)
        if not existing_chat:
            logger.warning(f"Chat {chat_id} not found. Creating it now...")
            try:
                chat_db.save_chat(chat_id=chat_id, title='Chat', messages=[])
                logger.info(f"Chat {chat_id} created successfully")
            except Exception as e:
                logger.error(f"Failed to create chat {chat_id}: {str(e)}", exc_info=True)
                return jsonify({'error': f'Failed to initialize chat: {str(e)}'}), 500
        
        # Get collection names for this chat
        chat_collection_names = chat_db.get_chat_collection_names(chat_id)
        
        logger.info(f"Retrieved {len(chat_collection_names)} collections for chat {chat_id}: {chat_collection_names}")
        
        if not chat_collection_names:
            # Debug: Check if the chat exists at all
            chat = chat_db.get_chat(chat_id)
            if chat:
                logger.warning(f"Chat {chat_id} exists but has no PDFs. Chat details: {chat}")
                return jsonify({
                    'error': 'No PDFs found for this chat. Please upload a PDF first.',
                    'chat_id': chat_id,
                    'has_chat': True,
                    'pdf_count': 0
                }), 400
            else:
                logger.error(f"Chat {chat_id} does not exist in database even after attempted creation")
                return jsonify({
                    'error': f'Chat {chat_id} could not be initialized',
                    'chat_id': chat_id,
                    'has_chat': False
                }), 500
        
        # Search across all collections for this chat and aggregate results
        # Search across all collections for this chat and aggregate results
        all_chunks = []
        all_embeddings = []
        all_metadatas = []

        for collection_name in chat_collection_names:
            try:
                rag_system = RAGSystem(
                    collection_name=collection_name,
                    db_path="PDF_ChromaDB",
                    n_results=n_results
                )
                chunks, embeddings, metadatas = rag_system._retrieve(query, n_results=n_results)
                all_chunks.extend(chunks)
                all_embeddings.extend(embeddings)
                all_metadatas.extend(metadatas)
            except Exception as e:
                logger.warning(f"Error retrieving from collection {collection_name}: {str(e)}")
                continue

        if not all_chunks:
            return jsonify({'error': 'No relevant information found in the uploaded PDFs'}), 400

        # Rerank results
        # We can use any rag_system instance for reranking as it's stateless logic, 
        # but we need one initialized.
        rag_system = RAGSystem(
            collection_name=chat_collection_names[0],
            db_path="PDF_ChromaDB",
            n_results=n_results
        )
        
        # We don't need to rerank here explicitly if we pass everything to generate_response
        # because generate_response now does reranking internally with the provided lists.
        # BUT, app.py logic was doing reranking to filter "context_chunks" effectively?
        # Actually generate_response does retrieval OR uses pre-retrieved, then Re-Ranks.
        # So we just pass the aggregated raw lists to generate_response.

        # Generate response
        response_text = ""
        metadata = {}

        if llm_provider == 'Ollama':
            if not selected_model:
                return jsonify({'error': 'No Ollama model selected'}), 400

            llm_response, response_time, docs_count, input_tokens, output_tokens = rag_system.generate_response(
                query=query, 
                ollama_model=selected_model,
                pre_retrieved_chunks=all_chunks,
                pre_retrieved_embeddings=all_embeddings,
                pre_retrieved_metadatas=all_metadatas
            )
            
            response_text = remove_tags(llm_response)
            metadata = {
                'model': selected_model,
                'provider': 'Ollama',
                'response_time': response_time,
                'documents_retrieved': docs_count,
                'input_tokens': input_tokens,
                'output_tokens': output_tokens
            }

        else:  # Sambanova
            if not api_key:
                # API key should be in request or env
                pass

            llm_response, response_time, docs_count, input_tokens, output_tokens = rag_system.generate_response2(
                query=query, 
                llm_name=selected_model,
                api_key=api_key,
                pre_retrieved_chunks=all_chunks,
                pre_retrieved_embeddings=all_embeddings,
                pre_retrieved_metadatas=all_metadatas
            )

            if not llm_response or 'Error' in llm_response or 'No Document retrieved' in llm_response:
                return jsonify({
                    'error': llm_response or 'Failed to generate response'
                }), 500

            response_text = remove_tags(llm_response)
            metadata = {
                'model': selected_model,
                'provider': 'Sambanova',
                'response_time': response_time,
                'documents_retrieved': docs_count,
                'input_tokens': input_tokens,
                'output_tokens': output_tokens
            }

        # Prepare messages for saving
        # The frontend might send an empty AI message as a placeholder.
        # We need to ensure the saved history has the actual response.
        
        # Check if the last message is an AI placeholder
        if messages and messages[-1]['role'] == 'ai' and not messages[-1]['content']:
            messages[-1]['content'] = response_text
            messages[-1]['metadata'] = metadata
        else:
            # Append new AI message
            messages.append({
                'role': 'ai',
                'content': response_text,
                'metadata': metadata,
                'timestamp': datetime.now().isoformat()
            })

        # Save chat to database
        try:
            logger.info(f"Saving chat {chat_id} with {len(messages)} messages (last msg content length: {len(response_text)})")
            chat_db.save_chat(
                chat_id=chat_id,
                title=messages[0]['content'][:50] + '...' if messages and messages[0]['content'] else 'New Chat',
                messages=messages
            )
        except Exception as e:
            logger.warning(f"Could not save chat: {str(e)}")

        return jsonify({
            'success': True,
            'response': response_text,
            'metadata': metadata
        })

    except Exception as e:
        logger.error(f"Error in chat: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/download-chat-pdf', methods=['POST'])
def download_chat_pdf():
    """Download chat history as PDF."""
    try:
        data = request.json
        messages = data.get('messages', [])

        if not messages:
            return jsonify({'error': 'No messages to export'}), 400

        pdf_buffer = generate_chat_pdf(messages)

        return send_file(
            pdf_buffer,
            mimetype='application/pdf',
            as_attachment=True,
            download_name=f'chat_history_{datetime.now().strftime("%Y%m%d_%H%M%S")}.pdf'
        )

    except Exception as e:
        logger.error(f"Error downloading PDF: {str(e)}")
        return jsonify({'error': str(e)}), 500

# ============ CHAT MANAGEMENT ENDPOINTS ============

@app.route('/api/chats', methods=['GET'])
def get_all_chats():
    """Get all chats (metadata only)."""
    try:
        chats = chat_db.get_all_chats()
        return jsonify({
            'success': True,
            'chats': chats
        })
    except Exception as e:
        logger.error(f"Error getting chats: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/chats/<chat_id>', methods=['GET'])
def get_chat(chat_id):
    """Get a specific chat with all messages."""
    try:
        chat = chat_db.get_chat(chat_id)
        if not chat:
            return jsonify({'error': 'Chat not found'}), 404
        
        # Get PDFs for this chat
        pdfs = chat_db.get_chat_pdfs(chat_id)
        
        return jsonify({
            'success': True,
            'chat': chat,
            'pdfs': pdfs
        })
    except Exception as e:
        logger.error(f"Error getting chat: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/chats', methods=['POST'])
def create_chat():
    """Create a new chat."""
    try:
        chat_id = str(uuid.uuid4())
        title = request.json.get('title', 'New Chat')
        
        chat_db.save_chat(
            chat_id=chat_id,
            title=title,
            messages=[]
        )
        
        return jsonify({
            'success': True,
            'chat_id': chat_id,
            'title': title
        })
    except Exception as e:
        logger.error(f"Error creating chat: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/chats/<chat_id>', methods=['PUT'])
def update_chat(chat_id):
    """Update chat title."""
    try:
        data = request.json
        title = data.get('title', '').strip()
        messages = data.get('messages')
        
        if not title and messages is None:
            return jsonify({'error': 'Title or messages required'}), 400
        
        chat = chat_db.get_chat(chat_id)
        if not chat:
            return jsonify({'error': 'Chat not found'}), 404
        
        # Use provided values or keep existing ones
        final_title = title if title else chat['title']
        final_messages = messages if messages is not None else chat['messages']
        
        chat_db.save_chat(
            chat_id=chat_id,
            title=final_title,
            messages=final_messages,
            pdf_ids=chat.get('pdf_ids', [])
        )
        
        return jsonify({'success': True})
    except Exception as e:
        logger.error(f"Error updating chat: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/generate-mindmap', methods=['POST'])
def generate_mindmap():
    """Generate a mindmap for a specific chat."""
    try:
        data = request.json
        chat_id = data.get('chat_id', '').strip()
        pdf_id = data.get('pdf_id', '').strip() 
        selected_model = data.get('selected_model', '')
        llm_provider = data.get('llm_provider', 'Ollama')
        
        if not chat_id:
            return jsonify({'error': 'Chat ID is required'}), 400
            
        if not selected_model:
            return jsonify({'error': 'Model is required'}), 400
            
        logger.info(f"Generating mindmap for chat: {chat_id}, pdf: {pdf_id} with {llm_provider}")
        
        # Get collection name
        collection_name = None
        
        if pdf_id:
            # Find specific collection for this PDF
            pdfs = chat_db.get_chat_pdfs(chat_id)
            target_pdf = next((p for p in pdfs if p['id'] == pdf_id), None)
            if target_pdf:
                collection_name = target_pdf['collection_name']
        
        if not collection_name:
            # Fallback to first collection available for chat
            chat_collection_names = chat_db.get_chat_collection_names(chat_id)
            if not chat_collection_names:
                return jsonify({'error': 'No PDFs found for this chat'}), 400
            collection_name = chat_collection_names[0]
        
        rag_system = RAGSystem(
            collection_name=collection_name, 
            db_path="PDF_ChromaDB"
        )
        
        mindmap_code = rag_system.generate_mindmap(selected_model, llm_provider)
        
        # Save mindmap if we have a pdf_id (which we should)
        if pdf_id:
             try:
                 chat_db.save_mindmap(pdf_id, mindmap_code)
                 logger.info(f"Saved mindmap for PDF {pdf_id}")
             except Exception as e:
                 logger.error(f"Failed to save mindmap: {str(e)}")

        return jsonify({
            'success': True,
            'mindmap': mindmap_code
        })
        
    except Exception as e:
        # Log the full stack trace
        logger.error(f"Error generating mindmap: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/api/chats/<chat_id>', methods=['DELETE'])
def delete_chat(chat_id):
    """Delete a chat and all its associated resources."""
    try:
        # Delete from database (this will cascade delete PDFs and embeddings)
        chat_db.delete_chat(chat_id)
        
        # Delete Chroma collections for this chat
        try:
            client = chromadb.PersistentClient(path="PDF_ChromaDB")
            collections = client.list_collections()
            for collection in collections:
                if chat_id.replace('-', '_') in collection.name:
                    client.delete_collection(name=collection.name)
        except Exception as e:
            logger.warning(f"Could not delete collections: {str(e)}")
        
        return jsonify({'success': True, 'message': 'Chat deleted'})
    except Exception as e:
        logger.error(f"Error deleting chat: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/delete-collection', methods=['POST'])
def delete_collection():
    """Delete the current PDF collection."""
    try:
        rag_system = RAGSystem(collection_name="pdf_content", db_path="PDF_ChromaDB")
        rag_system.delete_collection()

        # Clean up temp files
        if os.path.exists(app.config['UPLOAD_FOLDER']):
            shutil.rmtree(app.config['UPLOAD_FOLDER'])

        return jsonify({'success': True, 'message': 'Collection deleted'})

    except Exception as e:
        logger.error(f"Error deleting collection: {str(e)}")
        return jsonify({'error': str(e)}), 500

# Voice endpoints
whisper_model = None

@app.route('/api/stt', methods=['POST'])
def handle_stt():
    """Speech-to-Text endpoint."""
    global whisper_model
    try:
        if 'audio' not in request.files:
            return jsonify({'error': 'No audio file provided'}), 400
            
        file = request.files['audio']
        if file.filename == '':
            return jsonify({'error': 'No selected file'}), 400
            
        # Optional: Save temporarily
        temp_path = os.path.join(app.config['UPLOAD_FOLDER'], f"temp_stt_{uuid.uuid4().hex}.webm")
        file.save(temp_path)
        
        # Initialize whisper (lazy load on first request)
        if whisper_model is None:
            logger.info("Initializing faster-whisper model (base)...")
            # Using 'base' and CPU by default for broader compatibility without GPU setup.
            # int8 helps with memory. Can be updated to GPU if needed.
            whisper_model = WhisperModel("base", device="cpu", compute_type="int8")
            
        logger.info(f"Transcribing audio file: {temp_path}")
        segments, info = whisper_model.transcribe(temp_path, beam_size=5)
        text = " ".join([segment.text for segment in segments])
        
        logger.info(f"Transcription complete: {text[:50]}...")
        
        # Cleanup
        try:
            os.remove(temp_path)
            logger.info("Removed temporary audio file")
        except Exception as cleanup_err:
            logger.warning(f"Failed to cleanup temp file {temp_path}: {cleanup_err}")
            
        return jsonify({'text': text.strip()})
        
    except Exception as e:
        logger.error(f"Error in STT endpoint: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/tts', methods=['POST'])
def handle_tts():
    """Text-to-Speech endpoint using Edge-TTS."""
    try:
        data = request.json
        if not data or 'text' not in data:
            return jsonify({'error': 'No text provided'}), 400
            
        text = data['text'].strip()
        voice = data.get('voice', 'en-US-AndrewNeural') # fallback default

        if not text:
             return jsonify({'error': 'Empty text'}), 400
             
        output_file = f"tts_response_{uuid.uuid4().hex}.mp3"
        output_path = os.path.join(app.config['UPLOAD_FOLDER'], output_file)
        
        async def _generate_tts():
            logger.info(f"Generating TTS for: {text[:50]}... with voice: {voice}")
            communicate = edge_tts.Communicate(text, voice)
            await communicate.save(output_path)
            
        # Run async function mapping
        asyncio.run(_generate_tts())
        
        # For simplicity, returning the file directly. 
        # The browser will play the audio clip and tmp auto cleanups handle old files or user deleting cache
        return send_file(output_path, mimetype='audio/mpeg')
        
    except Exception as e:
        logger.error(f"Error in TTS endpoint: {str(e)}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    logger.info("Starting Flask app on http://0.0.0.0:5000")
    app.run(debug=True, host='0.0.0.0', port=5000)
