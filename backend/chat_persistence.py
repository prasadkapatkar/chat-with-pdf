"""
Chat persistence layer for storing and retrieving chat history.
Uses SQLite for chat metadata and associates embeddings with specific chats in Chroma.
"""

import json
import os
import sqlite3
from datetime import datetime
from typing import Dict, List, Optional
import logging

logger = logging.getLogger(__name__)


class ChatDatabase:
    """Manages chat history persistence using SQLite."""
    
    def __init__(self, db_path: str = "./chats.db"):
        self.db_path = db_path
        self.init_db()
    
    def init_db(self):
        """Initialize the database schema."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys for SQLite
            cursor.execute('PRAGMA foreign_keys = ON')
            
            # Create chats table
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS chats (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    messages TEXT NOT NULL,
                    pdf_ids TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
            ''')
            
            # Create pdf_files table to track PDFs associated with chats
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS pdf_files (
                    id TEXT PRIMARY KEY,
                    chat_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    file_path TEXT,
                    pages INTEGER,
                    created_at TEXT NOT NULL,
                    collection_name TEXT NOT NULL,
                    mindmap_data TEXT,
                    FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
                )
            ''')

            # Migration: Add mindmap_data column if it doesn't exist (for existing databases)
            try:
                cursor.execute('ALTER TABLE pdf_files ADD COLUMN mindmap_data TEXT')
                logger.info("Migrated pdf_files table: added mindmap_data column")
            except sqlite3.OperationalError:
                # Column likely already exists
                pass
            
            # Create chat_embeddings table to track which embeddings belong to which chat
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS chat_embeddings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    chat_id TEXT NOT NULL,
                    pdf_id TEXT NOT NULL,
                    collection_name TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE,
                    FOREIGN KEY (pdf_id) REFERENCES pdf_files(id) ON DELETE CASCADE
                )
            ''')
            
            conn.commit()
            conn.close()
            logger.info("Database initialized successfully")
        except Exception as e:
            logger.error(f"Error initializing database: {str(e)}")
            raise
    
    def save_chat(self, chat_id: str, title: str, messages: List[Dict], pdf_ids: List[str] = None):
        """Save or update a chat."""
        try:
            conn = sqlite3.connect(self.db_path)
            conn.isolation_level = None  # Autocommit mode
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            messages_json = json.dumps(messages, default=str)
            pdf_ids_json = json.dumps(pdf_ids or [])
            now = datetime.now().isoformat()
            
            logger.debug(f"[save_chat] Attempting to save chat: {chat_id}")
            
            # Check if chat exists
            cursor.execute('SELECT id FROM chats WHERE id = ?', (chat_id,))
            exists = cursor.fetchone()
            
            if exists:
                logger.debug(f"[save_chat] Chat {chat_id} exists, updating...")
                cursor.execute('''
                    UPDATE chats 
                    SET title = ?, messages = ?, pdf_ids = ?, updated_at = ?
                    WHERE id = ?
                ''', (title, messages_json, pdf_ids_json, now, chat_id))
                affected = cursor.rowcount
                logger.debug(f"[save_chat] UPDATE affected {affected} rows")
            else:
                logger.debug(f"[save_chat] Chat {chat_id} does not exist, inserting...")
                cursor.execute('''
                    INSERT INTO chats (id, title, messages, pdf_ids, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                ''', (chat_id, title, messages_json, pdf_ids_json, now, now))
                affected = cursor.rowcount
                logger.debug(f"[save_chat] INSERT affected {affected} rows")
            
            # Verify the save
            cursor.execute('SELECT id, title FROM chats WHERE id = ?', (chat_id,))
            verification = cursor.fetchone()
            
            conn.close()
            
            if verification:
                logger.info(f"✓ [save_chat] Chat {chat_id} saved and verified")
                return True
            else:
                logger.error(f"✗ [save_chat] Chat {chat_id} verification failed after save")
                raise Exception("Chat verification failed after save")
                
        except Exception as e:
            logger.error(f"✗ [save_chat] Error saving chat {chat_id}: {str(e)}", exc_info=True)
            raise
    
    def get_chat(self, chat_id: str) -> Optional[Dict]:
        """Retrieve a specific chat."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            cursor.execute('SELECT * FROM chats WHERE id = ?', (chat_id,))
            row = cursor.fetchone()
            conn.close()
            
            if not row:
                logger.debug(f"[get_chat] Chat {chat_id} not found in database")
                return None
            
            logger.debug(f"[get_chat] ✓ Chat {chat_id} found")
            return {
                'id': row[0],
                'title': row[1],
                'messages': json.loads(row[2]),
                'pdf_ids': json.loads(row[3]) if row[3] else [],
                'created_at': row[4],
                'updated_at': row[5]
            }
        except Exception as e:
            logger.error(f"Error retrieving chat: {str(e)}")
            raise
    
    def get_all_chats(self) -> List[Dict]:
        """Retrieve all chats (metadata only, not full messages)."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            cursor.execute('SELECT id, title, pdf_ids, created_at, updated_at FROM chats ORDER BY updated_at DESC')
            rows = cursor.fetchall()
            conn.close()
            
            chats = []
            for row in rows:
                chats.append({
                    'id': row[0],
                    'title': row[1],
                    'pdf_ids': json.loads(row[2]) if row[2] else [],
                    'created_at': row[3],
                    'updated_at': row[4]
                })
            
            return chats
        except Exception as e:
            logger.error(f"Error retrieving chats: {str(e)}")
            raise
    
    def delete_chat(self, chat_id: str):
        """Delete a chat and all its associated data."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            # Delete associated PDFs
            cursor.execute('DELETE FROM pdf_files WHERE chat_id = ?', (chat_id,))
            
            # Delete associated embeddings metadata
            cursor.execute('DELETE FROM chat_embeddings WHERE chat_id = ?', (chat_id,))
            
            # Delete chat
            cursor.execute('DELETE FROM chats WHERE id = ?', (chat_id,))
            
            conn.commit()
            conn.close()
            logger.info(f"Chat {chat_id} deleted successfully")
        except Exception as e:
            logger.error(f"Error deleting chat: {str(e)}")
            raise
    
    def save_pdf(self, pdf_id: str, chat_id: str, name: str, file_path: str, pages: int, collection_name: str):
        """Save PDF metadata and associate with a chat."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            now = datetime.now().isoformat()
            
            # First, ensure the chat exists in the database
            cursor.execute('SELECT id FROM chats WHERE id = ?', (chat_id,))
            if not cursor.fetchone():
                logger.info(f"Chat {chat_id} does not exist. Creating it now.")
                cursor.execute('''
                    INSERT INTO chats (id, title, messages, pdf_ids, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                ''', (chat_id, 'Untitled Chat', '[]', '[]', now, now))
                conn.commit()
            
            # Verify collection_name is not empty
            if not collection_name:
                raise ValueError("collection_name cannot be empty")
            
            # Insert PDF metadata
            logger.info(f"Inserting PDF: id={pdf_id}, chat_id={chat_id}, collection_name={collection_name}")
            cursor.execute('''
                INSERT OR REPLACE INTO pdf_files 
                (id, chat_id, name, file_path, pages, created_at, collection_name)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ''', (pdf_id, chat_id, name, file_path, pages, now, collection_name))
            
            # Track embedding metadata
            logger.info(f"Inserting embedding metadata: chat_id={chat_id}, pdf_id={pdf_id}, collection_name={collection_name}")
            cursor.execute('''
                INSERT INTO chat_embeddings (chat_id, pdf_id, collection_name, created_at)
                VALUES (?, ?, ?, ?)
            ''', (chat_id, pdf_id, collection_name, now))
            
            conn.commit()
            
            # Verify the insert
            cursor.execute('SELECT collection_name FROM pdf_files WHERE id = ?', (pdf_id,))
            result = cursor.fetchone()
            if result:
                logger.info(f"Verified PDF {pdf_id} stored with collection_name: {result[0]}")
            else:
                logger.error(f"Failed to verify PDF {pdf_id} in database")
            
            conn.close()
            logger.info(f"PDF {pdf_id} saved for chat {chat_id} with collection {collection_name}")
        except Exception as e:
            logger.error(f"Error saving PDF: {str(e)}", exc_info=True)
            raise

    def save_mindmap(self, pdf_id: str, mindmap_data: str):
        """Save mindmap data for a specific PDF."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            cursor.execute('''
                UPDATE pdf_files 
                SET mindmap_data = ?
                WHERE id = ?
            ''', (mindmap_data, pdf_id))
            
            if cursor.rowcount == 0:
                logger.warning(f"No PDF found with id {pdf_id} to save mindmap")
            else:
                logger.info(f"Saved mindmap for PDF {pdf_id}")
                
            conn.commit()
            conn.close()
        except Exception as e:
            logger.error(f"Error saving mindmap: {str(e)}")
            raise

    def get_chat_pdfs(self, chat_id: str) -> List[Dict]:
        """Get all PDFs associated with a chat."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            cursor.execute('''
                SELECT id, name, file_path, pages, collection_name, mindmap_data
                FROM pdf_files 
                WHERE chat_id = ?
            ''', (chat_id,))
            rows = cursor.fetchall()
            conn.close()
            
            pdfs = []
            for row in rows:
                pdfs.append({
                    'id': row[0],
                    'name': row[1],
                    'file_path': row[2],
                    'pages': row[3],
                    'collection_name': row[4],
                    'mindmap': row[5]  # Add mindmap data
                })
            
            return pdfs
        except Exception as e:
            logger.error(f"Error retrieving chat PDFs: {str(e)}")
            raise
    
    def get_chat_collection_names(self, chat_id: str) -> List[str]:
        """Get all Chroma collection names associated with a chat."""
        try:
            conn = sqlite3.connect(self.db_path)
            cursor = conn.cursor()
            
            # Enable foreign keys
            cursor.execute('PRAGMA foreign_keys = ON')
            
            # Debug: Check if chat exists
            cursor.execute('SELECT id, title FROM chats WHERE id = ?', (chat_id,))
            chat_row = cursor.fetchone()
            if chat_row:
                logger.info(f"Chat {chat_id} found: {chat_row[1]}")
            else:
                logger.warning(f"Chat {chat_id} not found in database")
            
            # First get PDFs from pdf_files table which is the source of truth
            cursor.execute('''
                SELECT DISTINCT collection_name
                FROM pdf_files
                WHERE chat_id = ?
            ''', (chat_id,))
            rows = cursor.fetchall()
            
            # Debug: Log all PDFs for this chat
            cursor.execute('''
                SELECT id, name, collection_name
                FROM pdf_files
                WHERE chat_id = ?
            ''', (chat_id,))
            all_pdfs = cursor.fetchall()
            logger.info(f"PDFs for chat {chat_id}: {all_pdfs}")
            
            conn.close()
            
            collection_names = [row[0] for row in rows if row[0]]  # Filter out None values
            
            if not collection_names:
                logger.warning(f"No collections found for chat {chat_id}")
            else:
                logger.info(f"Found {len(collection_names)} collections for chat {chat_id}: {collection_names}")
            
            return collection_names
        except Exception as e:
            logger.error(f"Error retrieving collection names for chat {chat_id}: {str(e)}", exc_info=True)
            raise
