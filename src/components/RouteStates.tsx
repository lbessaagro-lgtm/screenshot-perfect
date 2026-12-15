import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-lg font-bold">Não foi possível carregar esta página</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error instanceof Error ? error.message : "Tente novamente em instantes."}
      </p>
      <Button
        className="mt-6"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Tentar novamente
      </Button>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-lg font-bold">Não encontramos este registro</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ele pode ter sido removido ou você não tem acesso a ele.
      </p>
      <Button asChild className="mt-6">
        <Link to="/produtor">Voltar ao painel</Link>
      </Button>
    </div>
  );
}
