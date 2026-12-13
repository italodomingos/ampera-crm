import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Boxes, Building2, ShieldCheck, Wrench, ChevronDown, FileText, Home, LogOut, Menu, Receipt, ShoppingCart, Tag, Truck, Users, Wallet, Zap } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cx } from '../components/ui';

interface NavItem { to?: string; label: string; icon: typeof Home; soon?: boolean }
const groups: { title: string; items: NavItem[] }[] = [
  { title: '', items: [{ to: '/', label: 'Início', icon: Home }] },
  {
    title: 'Cadastros',
    items: [
      { to: '/pessoas', label: 'Clientes e fornecedores', icon: Users },
      { to: '/produtos', label: 'Produtos', icon: Boxes },
      { to: '/tabelas-preco', label: 'Tabelas de preço', icon: Tag },
    ],
  },
  { title: 'Operação', items: [{ to: '/estoque', label: 'Estoque', icon: Truck }, { to: '/vendas', label: 'Vendas', icon: ShoppingCart }, { to: '/compras', label: 'Compras', icon: Receipt }] },
  { title: 'Assistência técnica', items: [{ to: '/garantias', label: 'Garantias', icon: ShieldCheck }, { to: '/ordens-servico', label: 'Ordens de serviço', icon: Wrench }] },
  { title: 'Gestão', items: [{ to: '/contas-receber', label: 'Contas a receber', icon: Wallet }, { to: '/contas-pagar', label: 'Contas a pagar', icon: Wallet }, { label: 'Fiscal (NF-e)', icon: FileText, soon: true }] },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex h-full flex-col bg-slate-900 text-slate-300">
      <div className="flex items-center gap-2 px-5 py-4 text-white">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-500 text-slate-900"><Zap className="size-5" /></span>
        <span className="text-lg font-semibold tracking-tight">Ampera</span>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {groups.map((g) => (
          <div key={g.title || 'root'}>
            {g.title && <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g.title}</p>}
            <ul className="space-y-0.5">
              {g.items.map((i) => (
                <li key={i.label}>
                  {i.to ? (
                    <NavLink
                      to={i.to}
                      end={i.to === '/'}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cx('flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors', isActive ? 'bg-slate-800 font-medium text-white' : 'hover:bg-slate-800/60 hover:text-white')
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <i.icon className={cx('size-4', isActive && 'text-brand-400')} />
                          {i.label}
                        </>
                      )}
                    </NavLink>
                  ) : (
                    <span className="flex cursor-not-allowed items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-slate-500" title="Em desenvolvimento">
                      <i.icon className="size-4" />
                      {i.label}
                      <span className="ml-auto rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">em breve</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

export function AppLayout() {
  const { usuario, empresas, empresaAtiva, setEmpresa, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const atual = empresas.find((e) => e.id === empresaAtiva);

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 lg:block"><Sidebar /></aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-64"><Sidebar onNavigate={() => setOpen(false)} /></aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4">
          <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu">
            <Menu className="size-5" />
          </button>

          <div className="flex items-center gap-2 text-sm">
            <Building2 className="size-4 text-slate-400" />
            {empresas.length > 1 ? (
              <div className="relative">
                <select
                  aria-label="Empresa ativa"
                  value={empresaAtiva ?? ''}
                  onChange={(e) => setEmpresa(e.target.value)}
                  className="appearance-none rounded-md border border-slate-200 bg-white py-1.5 pl-2.5 pr-8 text-sm font-medium"
                >
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia ?? e.razaoSocial}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              </div>
            ) : (
              <span className="font-medium">{atual ? (atual.nomeFantasia ?? atual.razaoSocial) : '…'}</span>
            )}
          </div>

          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-slate-500 sm:inline">{usuario?.nome}</span>
            <button onClick={() => void logout()} className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-slate-600 hover:bg-slate-100">
              <LogOut className="size-4" /> Sair
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-5 lg:p-7">
          <div className="mx-auto max-w-7xl"><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
