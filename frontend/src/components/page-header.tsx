'use client';

import { motion } from 'framer-motion';

type Props = {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
};

export function PageHeader({ title, description, icon, actions }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3.5">
        {icon && (
          <div className="gradient-brand mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-lg shadow-indigo-500/20">
            {icon}
          </div>
        )}
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[26px]">{title}</h1>
          {description && (
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </motion.div>
  );
}
