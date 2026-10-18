'use client';

import { AnimatePresence, motion } from 'framer-motion';

export function Modal(props: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      {props.open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={props.onClose}
        >
          <motion.div
            role="dialog"
            aria-label={props.title}
            className="panel w-full max-w-md rounded-b-none bg-navy-900/95 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl"
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-black">{props.title}</h2>
              <button onClick={props.onClose} className="rounded-full px-3 py-1 text-2xl text-white/60 hover:bg-white/10" aria-label="Close">
                ×
              </button>
            </div>
            {props.children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
