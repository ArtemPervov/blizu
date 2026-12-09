import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { AuthProvider, I18nProvider, ToastProvider } from "./lib";
import { PwaStatus } from "./components/PwaStatus";
import App from "./App";
import "./styles.css";
import "./marketplace.css";
import "./refined.css";
import "./operator.css";
import "./admin.css";
import "./adriatic-light.css";
import "./controls.css";
import "./telegram.css";
import "./listing-cards.css";
import "./listing-detail.css";
import "./mobile.css";
import "./profile.css";
import "./interface.css";
import "./assistant.css";
import "./desktop-marketplace.css";
import "./category-tiles.css";
import "./pwa.css";
import "./membership.css";
import "./account-polish.css";
import "./dark-theme.css";
import { MarketProvider } from "./market-state";
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1, refetchOnWindowFocus: false },
  },
});
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <I18nProvider>
          {import.meta.env.PROD && !Capacitor.isNativePlatform() && <PwaStatus />}
          <ToastProvider>
            <AuthProvider>
              <MarketProvider>
                <App />
              </MarketProvider>
            </AuthProvider>
          </ToastProvider>
        </I18nProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
