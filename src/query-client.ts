// One QueryClient for the whole app; the provider in app/_layout.tsx uses
// this instance. Import it for cache calls outside components, for example
// queryClient.invalidateQueries or setQueryData in websocket or push
// handlers; inside components useQueryClient() returns this same instance.
import { QueryClient } from "@tanstack/react-query";

// networkMode "always": senza rete le richieste partono comunque (api.ts usa le copie salvate e la coda offline)
export const queryClient = new QueryClient({
  defaultOptions: {
    // senza server non riprovo: si usa subito la copia del telefono (niente attese in officina o sul campo)
    queries: { networkMode: "always", retry: (n, e) => !(e instanceof Error && "status" in e && (e as { status: number }).status === 0) && n < 2 },
    mutations: { networkMode: "always" },
  },
});
