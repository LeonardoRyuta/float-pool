import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { createConfig, WagmiProvider } from "wagmi";
import { injected } from "wagmi/connectors";
import { ReaderPage } from "../features/reader";
import { ReplayPage } from "../features/replay";
import { AddPage } from "../pages/Add";
import { CashOutPage } from "../pages/CashOut";
import { Entry } from "../pages/Entry";
import { Home } from "../pages/Home";
import { HowPage } from "../pages/How";
import { LimitsPage } from "../pages/Limits";
import { NetworkPage } from "../pages/Network";
import { NetworkDetailsPage } from "../pages/NetworkDetails";
import { OutsidePage } from "../pages/Outside";
import { PayPage } from "../pages/Pay";
import { ReceivedPage } from "../pages/Received";
import { RoundPage } from "../pages/Round";
import { RoundDetailsPage } from "../pages/RoundDetails";
import { Selftest } from "../pages/Selftest";
import { TakeOutPage } from "../pages/TakeOut";
import { TxPage } from "../pages/Tx";
import { WalletPage } from "../pages/Wallet";
import type { CameFrom } from "./card";
import { CastProvider } from "./cast";
import { chain, transport } from "./env";
import { isTxHash, paths, txPath } from "./paths";
import { PRIVATE } from "./route";
import { SignerProvider } from "./signer";

// A browser wallet sends through servers of its own, so with the private network on this page does not talk to one.
const wagmi = createConfig({ chains: [chain], connectors: PRIVATE ? [] : [injected()], multiInjectedProviderDiscovery: !PRIVATE, transports: { 97: transport, 31337: transport } });
const queries = new QueryClient({ defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } } });

/** A link opens the next page at its top. Back and forward are left to the browser. */
function StartAtTop() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  useLayoutEffect(() => {
    if (how !== "POP") window.scrollTo(0, 0);
  }, [pathname, how]);
  return null;
}

/**
 * Addresses from before every transaction had a page: `?tx=0x…` behind any other page, with `&who=1`. What else is in the
 * address stays in it, before the hash and after it.
 */
function Pages() {
  const { pathname, search } = useLocation();
  const asked = new URLSearchParams(search);
  const tx = asked.get("tx");
  if (isTxHash(tx) && !pathname.startsWith("/tx/")) {
    const who = asked.has("who");
    asked.delete("tx");
    asked.delete("who");
    const rest = asked.toString();
    const to = txPath(tx, who);
    return <Navigate replace to={rest ? `${to}${who ? "&" : "?"}${rest}` : to} state={{ from: rest ? `${pathname}?${rest}` : pathname } satisfies CameFrom} />;
  }
  return (
    <Routes>
      <Route path={paths.home} element={<Home />} />
      <Route path={paths.app} element={<Entry />} />
      <Route path={paths.pay} element={<PayPage />} />
      <Route path={paths.received} element={<ReceivedPage />} />
      <Route path="/tx/:hash" element={<TxPage />} />
      <Route path={paths.round} element={<RoundPage />} />
      <Route path="/round/:id" element={<RoundPage />} />
      <Route path="/round/:id/details" element={<RoundDetailsPage />} />
      <Route path={paths.add} element={<AddPage />} />
      <Route path={paths.takeOut} element={<TakeOutPage />} />
      <Route path={paths.cashOut} element={<CashOutPage />} />
      <Route path={paths.wallet} element={<WalletPage />} />
      <Route path={paths.network} element={<NetworkPage />} />
      <Route path={paths.networkDetails} element={<NetworkDetailsPage />} />
      <Route path={paths.outside} element={<OutsidePage />} />
      <Route path={paths.how} element={<HowPage />} />
      <Route path={paths.reader} element={<ReaderPage />} />
      <Route path={paths.limits} element={<LimitsPage />} />
      <Route path={paths.replay} element={<ReplayPage />} />
      <Route path="/replay/:name" element={<ReplayPage />} />
      <Route path="/selftest" element={<Selftest />} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}

export function App() {
  return (
    <WagmiProvider config={wagmi}>
      <QueryClientProvider client={queries}>
        <HashRouter>
          <StartAtTop />
          <SignerProvider>
            <CastProvider>
              <Pages />
            </CastProvider>
          </SignerProvider>
        </HashRouter>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
