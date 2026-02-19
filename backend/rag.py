import logging
import chromadb
import tiktoken
import time, os
import numpy as np
from rank_bm25 import BM25Okapi
from nltk.tokenize import word_tokenize

from llm_inference import LLMInference

from dotenv import load_dotenv
load_dotenv()

API_KEY = os.getenv('API_KEY')

class RAGSystem :
    def __init__(
            self, collection_name: str, 
            db_path: str ="PDF_ChromaDB", 
            n_results: int = 5
        ) :

        self.collection_name = collection_name
        self.db_path = db_path
        self.n_results = n_results

        if not self.collection_name:
            raise ValueError("'collection_name' parameter is required.")

        self.llm_inference = LLMInference()

        # Initialize embedding model to match what's used in app.py
        # app.py uses: embedding=OllamaEmbeddings(model="nomic-embed-text:latest")
        from langchain_ollama import OllamaEmbeddings
        self.embedding_model = OllamaEmbeddings(model="nomic-embed-text:latest")

        self.logger = self._setup_logging()
        self.client = chromadb.PersistentClient(path=self.db_path)
        self.collection = self.client.get_or_create_collection(name=self.collection_name)
    
    def _setup_logging(self) -> logging.Logger:
        logger = logging.getLogger(__name__)
        logger.setLevel(logging.INFO)
        logger.handlers.clear()
        
        console_handler = logging.StreamHandler()
        console_handler.setLevel(logging.INFO)
        
        formatter = logging.Formatter("%(asctime)s - %(levelname)s - %(message)s")
        console_handler.setFormatter(formatter)

        logger.addHandler(console_handler)
        return logger
    
    def _format_time(self, response_time):
        minutes = response_time // 60
        seconds = response_time % 60
        return f"{int(minutes)}m {int(seconds)}s" if minutes else f"Time: {int(seconds)}s"
    
    def _generate_embeddings(self, text: str):
        # Use LangChain embeddings for consistency
        return self.embedding_model.embed_query(text)
    
    def _get_tokens_count(self, text: str):
        """Returns the number of tokens in the given text."""
        try:
            encoding = tiktoken.encoding_for_model("gpt-3.5-turbo")
            return len(encoding.encode(text))
        except Exception:
            # Fallback if tiktoken fails
            return len(text.split())
    
    def _retrieve(self, user_text: str, n_results: int = 10):
        embedding = self._generate_embeddings(user_text)
        
        # Get actual number of documents in collection
        collection_count = self.collection.count()
        
        # Adjust n_results to not exceed available documents
        safe_n_results = min(n_results, collection_count)
        
        if safe_n_results == 0:
            return [], [], []
        
        results = self.collection.query(
            query_embeddings=[embedding],
            n_results=safe_n_results,
            include=["documents", "embeddings", "distances", "metadatas"]
        )

        if not results['documents']:
            return [], [], []

        chunks = results["documents"][0]
        embeddings = results["embeddings"][0]
        metadatas = results["metadatas"][0]

        return chunks, embeddings, metadatas

    def _rerank_docs(self, chunks: list[str], embeddings: list[list[float]], metadatas: list[dict], query: str, top_k: int = 5):
        """Ranks text chunks using BM25 + semantic similarity and RETURNS INDICES."""

        try:
            valid_chunks = []
            valid_embeddings = []
            valid_metadatas = []
            index_map = []

            for i, chunk in enumerate(chunks):
                if isinstance(chunk, str) and chunk.strip():
                    valid_chunks.append(chunk)
                    index_map.append(i)

                    # Validate embedding exists and is a proper list/array
                    if embeddings is not None and i < len(embeddings) and embeddings[i] is not None:
                        emb = embeddings[i]
                        # Ensure embedding is in the correct format
                        if isinstance(emb, (list, np.ndarray)):
                            valid_embeddings.append(emb)
                    
                    # Validate metadata
                    if metadatas is not None and i < len(metadatas):
                         valid_metadatas.append(metadatas[i])
                    else:
                         valid_metadatas.append({})

            if len(valid_chunks) == 0 or len(valid_embeddings) == 0:
                self.logger.warning("No valid chunks or embeddings found for reranking")
                return []

            # ----- BM25 -----
            tokenized_chunks = [word_tokenize(chunk.lower()) for chunk in valid_chunks]
            bm25 = BM25Okapi(tokenized_chunks)
            bm25_scores = bm25.get_scores(word_tokenize(query.lower()))

            # ----- Semantic similarity -----
            query_embedding = np.array(self._generate_embeddings(query), dtype=np.float32)
            chunk_embeddings = np.array(valid_embeddings, dtype=np.float32)

            if chunk_embeddings.ndim != 2 or query_embedding.ndim != 1:
                self.logger.warning("Embedding dimensions are not as expected")
                return []

            dot_product = np.dot(chunk_embeddings, query_embedding)
            query_norm = np.linalg.norm(query_embedding)
            chunk_norms = np.linalg.norm(chunk_embeddings, axis=1)

            semantic_scores = dot_product / (chunk_norms * query_norm + 1e-10)

            # ----- Combined scoring (stable) -----
            combined_scores = (0.7 * semantic_scores) + (0.3 * bm25_scores)

            ranked_indices = np.argsort(combined_scores)[::-1][:top_k]

            # Return ORIGINAL indices (not filtered ones)
            return [index_map[i] for i in ranked_indices]
        
        except Exception as e:
            self.logger.error(f"Error in _rerank_docs: {str(e)}")
            return []
    
    def _get_prompt(self, query, context) :
        prompt = f"""
        You are an AI assistant specialized in answering questions based **only** on the provided context. 
        The context is a part of a document (PDF).
        The context is structured with sections separated by `########`. 

        ### **Context:**  
            '''  
            {context}  
            '''  

        ### **Question:**  
            "{query}"  

        ### **Instructions:**  
            - Answer concisely and accurately using only the given context.  
            - Combine information from multiple sections if needed
            - If answer spans sections, merge them into one answer
            - If the context is unclear, just give me what did you find.
            - Answer directly and concisely.

        ### **Answer:**

        """
        return prompt
    
    # - If the context is unclear, just give me what did you find.
    # - If the context is missing state: "The provided context does not contain enough information." (but try to answer) 
    
    def generate_response(
            self, 
            query: str, 
            ollama_model: str, 
            pre_retrieved_chunks: list = None,
            pre_retrieved_embeddings: list = None,
            pre_retrieved_metadatas: list = None
        ):
        if not ollama_model:
            return "Error: Choose an ollama LLM", "0s", 0, 0, 0

        self.logger.info(f"--> Generate Response Using Ollama LLM : {ollama_model}")

        if pre_retrieved_chunks is not None:
             chunks = pre_retrieved_chunks
             embeddings = pre_retrieved_embeddings
             metadatas = pre_retrieved_metadatas
             self.logger.info(f"Using pre-retrieved context: {len(chunks)} chunks")
        else:
             chunks, embeddings, metadatas = self._retrieve(query, n_results=50)

        if not chunks:
            return "No relevant information found, database may be empty.", "0s", 0, 0, 0

        # Get best chunk indices
        top_indices = self._rerank_docs(
            chunks=chunks,
            embeddings=embeddings,
            metadatas=metadatas,
            query=query,
            top_k=self.n_results
        )

        # -------- Context Construction with Sources --------
        context_parts = []
        
        # We need to handle expanded docs carefully with metadata
        # For now, let's just use the top ranked docs directly to simplify source attribution
        # Expanding indices makes source tracking harder unless we map indices back
        
        # Simple approach: Use only top ranked docs and attach their metadata
        for idx in top_indices:
            if idx < len(chunks):
                text = chunks[idx]
                meta = metadatas[idx] if idx < len(metadatas) else {}
                
                source_info = ""
                if meta:
                     # Try to get source/page
                     source = meta.get('source', '')
                     # If source is full path, get just filename/basename
                     if source:
                         source = os.path.basename(source)
                         
                     page = meta.get('page', '')
                     if source and page:
                         source_info = f"\n[Source: {source}, Page: {int(page) + 1}]" # Page 0-indexed usually
                     elif source:
                         source_info = f"\n[Source: {source}]"
                
                context_parts.append(f"{text}{source_info}")

        context = "\n\n########\n\n".join(context_parts)

        prompt = self._get_prompt(query, context)

        self.logger.info(f"-> User Query : {query}")
        self.logger.info(f"-> Context length : {len(context)} chars")

        input_tokens = self._get_tokens_count(prompt)

        start_time = time.time()

        response = self.llm_inference.generate_text(
            prompt=prompt,
            model_name=ollama_model,
            llm_provider='Ollama'
        )

        output_tokens = self._get_tokens_count(response)
        response_time = time.time() - start_time

        self.logger.info(f"-> LLM Response : {response}")

        return response, self._format_time(response_time), self.n_results, input_tokens, output_tokens
    
    def generate_response2(
            self, 
            query, 
            llm_name='QwQ-32B', 
            api_key=None,
            pre_retrieved_chunks: list = None,
            pre_retrieved_embeddings: list = None,
            pre_retrieved_metadatas: list = None
        ) :

        if not api_key and not API_KEY :
            return "Set OpenRouter API Key", "0s", 0, 0, 0
        
        api_key = api_key if api_key else API_KEY

        self.logger.info(f"--> Generate Response Using OpenRouter LLM : {llm_name}")

        try:
            if pre_retrieved_chunks is not None:
                 chunks = pre_retrieved_chunks
                 embeddings = pre_retrieved_embeddings
                 metadatas = pre_retrieved_metadatas
            else:
                 chunks, embeddings, metadatas = self._retrieve(query, n_results=50)

            if not chunks:
                return "No relevant information found, may be the data base is empty.", "0s", 0, 0, 0
            
            top_indices = self._rerank_docs(chunks=chunks, embeddings=embeddings, metadatas=metadatas, query=query, top_k=self.n_results)

            if not top_indices:
                return "Error retrieving relevant documents. Please try again.", "0s", 0, 0, 0

            # Filter top chunks and metadatas
            reranked_retrieved_docs = []
            reranked_metadatas = []
            
            for idx in top_indices:
                if idx < len(chunks):
                    reranked_retrieved_docs.append(chunks[idx])
                    if idx < len(metadatas):
                         reranked_metadatas.append(metadatas[idx])
                    else:
                         reranked_metadatas.append({})

            if not reranked_retrieved_docs:
                return "No relevant documents found after reranking.", "0s", 0, 0, 0

            # Construct context with sources
            context_parts = []
            for text, meta in zip(reranked_retrieved_docs, reranked_metadatas):
                source_info = ""
                if meta:
                     source = meta.get('source', '')
                     if source:
                         source = os.path.basename(source)
                     page = meta.get('page', '')
                     if source and page:
                         source_info = f"\n[Source: {source}, Page: {int(page) + 1}]"
                     elif source:
                         source_info = f"\n[Source: {source}]"
                context_parts.append(f"{text}{source_info}")

            context = "\n\n########\n\n".join(context_parts)

            self.logger.info(f"-> Context : {context}")

            prompt = self._get_prompt(query, context)

            start_time = time.time()

            response = self.llm_inference.generate_text(prompt=prompt, model_name=llm_name, llm_provider='Sambanova')

            input_prompt_token_count = response[1]
            output_token_count = self._get_tokens_count(response[0])
            response_time = time.time() - start_time
            self.logger.info(f"-> LLM Response : {response[0]}")
            self.logger.info(f"-> Output token count : {output_token_count} | Input token count : {input_prompt_token_count}  |  response time : {self._format_time(response_time)}")
            
            return response[0], self._format_time(response_time), self.n_results , input_prompt_token_count, output_token_count
        
        except Exception as e:
            error_msg = f"Error generating response: {str(e)}"
            self.logger.error(error_msg)
            return "An error occurred processing your request. Please try again.", "0s", 0, 0, 0

    def generate_mindmap(self, ollama_model: str, llm_provider: str = 'Ollama'):
        """Generates a Mermaid JS mindmap based on the document content."""
        if not ollama_model:
            return "Error: Choose an LLM"

        self.logger.info(f"--> Generating Mindmap Using {llm_provider} LLM : {ollama_model}")

        # Retrieve broad context for mindmap
        query = "Main topics, key concepts, structure, and hierarchy of the document."
        chunks, embeddings, metadatas = self._retrieve(query, n_results=20) # Get more chunks for a broad view

        if not chunks:
            self.logger.warning("No relevant information found for mindmap.")
            raise ValueError("No relevant information found in the document to generate a mindmap.")

        # Rerank to get best representative chunks
        top_indices = self._rerank_docs(
            chunks=chunks,
            embeddings=embeddings,
            metadatas=metadatas,
            query=query,
            top_k=10
        )

        context_docs = [chunks[i] for i in top_indices if i < len(chunks)]
        context = "\n\n".join(context_docs)

        prompt = f"""
        You are an expert in creating visual summaries.
        Based on the provided text context, generate a Mermaid JS `mindmap` structure.
        
        ### Context:
        {context}

        ### Instructions:
        1. Output **ONLY** the Mermaid `mindmap` code.
        2. Do not include markdown code blocks (```mermaid ... ```). Just the code.
        3. Start with `mindmap` and `  root((Title))`.
        4. Use indentation to show hierarchy.
        5. Keep node labels short (1-4 words).
        6. Do not include any explanations or other text.

        ### Example Output:
        mindmap
          root((Central Topic))
            Key Concept 1
              Detail A
              Detail B
            Key Concept 2
              Detail C

        ### Your Output:
        """

        self.logger.info("-> Sending Mindmap Prompt to LLM")
        
        response = self.llm_inference.generate_text(
            prompt=prompt,
            model_name=ollama_model,
            llm_provider=llm_provider
        )

        if isinstance(response, dict) and "error" in response:
            self.logger.error(f"LLM Error: {response.get('details', response.get('error'))}")
            raise RuntimeError(f"LLM generation failed: {response.get('error')}")

        # Clean up response: extract code block if present
        import re
        match = re.search(r"```(?:mermaid)?(.*?)```", response, re.DOTALL)
        if match:
            clean_response = match.group(1).strip()
        else:
            # Fallback: remove potential markdown markers if not in a block or if raw text
            clean_response = response.replace("```mermaid", "").replace("```", "").strip()

        # Remove any "Here is the mindmap" conversational filler if still present at start
        if not clean_response.startswith("mindmap"):
            # Try to find the start of the mindmap
            mindmap_start = clean_response.find("mindmap")
            if mindmap_start != -1:
                clean_response = clean_response[mindmap_start:]
        
        self.logger.info("-> Generated Mindmap")
        return clean_response

    def delete_collection(self):
        self.client.delete_collection(self.collection_name)

if __name__ == "__main__":
    rag_system = RAGSystem(collection_name="pdf_content", db_path="PDF_ChromaDB", n_results=5)
    print(rag_system.generate_response2("What is the name of the book ?", "QwQ-32B"))