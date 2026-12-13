import { useEffect, useState, type ReactNode } from 'react';
import { Button } from './ui';

/** Ação destrutiva em dois cliques: o primeiro pede confirmação, o segundo executa. */
export function ConfirmButton({ onConfirm, children, loading }: { onConfirm(): void; children: ReactNode; loading?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      variant={armed ? 'danger' : 'ghost'}
      size="sm"
      loading={loading}
      onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}
    >
      {armed ? 'Confirmar?' : children}
    </Button>
  );
}
