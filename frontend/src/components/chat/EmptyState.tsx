import { FileText } from 'lucide-react';
import { motion } from 'framer-motion';

export function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center h-full px-4 py-12">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="text-center max-w-lg"
      >
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-5">
          <FileText className="h-7 w-7 text-primary" />
        </div>
        <h2 className="text-2xl font-display font-semibold mb-2">Chat with your PDFs</h2>
        <p className="text-muted-foreground text-sm">
          Upload a document and ask questions. Get instant insights powered by AI.
        </p>
      </motion.div>
    </div>
  );
}
