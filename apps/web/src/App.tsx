import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Spinner } from './components/ui';
import { AppLayout } from './layout/AppLayout';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { PessoasPage } from './pages/Pessoas';
import { ProdutosPage } from './pages/Produtos';
import { EstoquePage } from './pages/Estoque';
import { TabelasPrecoPage } from './pages/TabelasPreco';
import { VendasPage } from './pages/Vendas';
import { VendaEditorPage } from './pages/VendaEditor';
import { VendaDetalhePage } from './pages/VendaDetalhe';
import { ContasReceberPage } from './pages/ContasReceber';
import { ComprasPage } from './pages/Compras';
import { CompraEditorPage } from './pages/CompraEditor';
import { CompraDetalhePage } from './pages/CompraDetalhe';
import { ContasPagarPage } from './pages/ContasPagar';
import { GarantiasPage } from './pages/Garantias';
import { GarantiaDetalhePage } from './pages/GarantiaDetalhe';
import { OrdensServicoPage } from './pages/OrdensServico';

function Protected({ children }: { children: React.ReactNode }) {
  const { usuario, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div className="grid h-full place-items-center"><Spinner className="size-8" /></div>;
  if (!usuario) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route index element={<DashboardPage />} />
        <Route path="pessoas" element={<PessoasPage />} />
        <Route path="produtos" element={<ProdutosPage />} />
        <Route path="estoque" element={<EstoquePage />} />
        <Route path="tabelas-preco" element={<TabelasPrecoPage />} />
        <Route path="vendas" element={<VendasPage />} />
        <Route path="vendas/nova" element={<VendaEditorPage />} />
        <Route path="vendas/:id" element={<VendaDetalhePage />} />
        <Route path="vendas/:id/editar" element={<VendaEditorPage />} />
        <Route path="contas-receber" element={<ContasReceberPage />} />
        <Route path="compras" element={<ComprasPage />} />
        <Route path="compras/nova" element={<CompraEditorPage />} />
        <Route path="compras/:id" element={<CompraDetalhePage />} />
        <Route path="compras/:id/editar" element={<CompraEditorPage />} />
        <Route path="contas-pagar" element={<ContasPagarPage />} />
        <Route path="garantias" element={<GarantiasPage />} />
        <Route path="garantias/:id" element={<GarantiaDetalhePage />} />
        <Route path="ordens-servico" element={<OrdensServicoPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
