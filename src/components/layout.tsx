import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type CrumbTo = "/produtor" | "/empresa" | "/empresa/visitas" | "/empresa/pedidos" | "/conta";
export type Crumb = { label: string; to?: CrumbTo };

/** Breadcrumb: the module and the screen, in place of loose "back" links. */
export function Trail({ trail }: { trail: Crumb[] }) {
  return (
    <nav aria-label="Você está em">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        {trail.map((crumb, index) => (
          <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1">
            {index > 0 ? <ChevronRight className="size-3 shrink-0" aria-hidden="true" /> : null}
            {crumb.to ? (
              <Link to={crumb.to} className="truncate underline-offset-2 hover:underline">
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate font-semibold text-foreground" aria-current="page">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Page title block shared by every signed-in screen: where you are, what it is, what you can do. */
export function PageHeader({
  trail,
  eyebrow,
  title,
  summary,
  actions,
}: {
  trail: Crumb[];
  eyebrow?: ReactNode;
  title: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="border-b pb-4">
      <Trail trail={trail} />
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-0.5 text-2xl font-bold break-words sm:text-[1.75rem] sm:leading-9">
            {title}
          </h1>
          {summary ? <p className="mt-1 text-sm text-muted-foreground">{summary}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

/** Dark green title band of the two home panels, with the main command on the right. */
export function AreaBanner({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid gap-4 bg-forest px-5 py-5 text-primary-foreground sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-xs font-semibold tracking-wide text-lime uppercase">{eyebrow}</p>
        ) : null}
        <h1 className="mt-0.5 text-2xl font-bold break-words sm:text-3xl">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-primary-foreground/85">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/** Row of indicators: label above, figure below, separated by hairlines. */
export function StatStrip({ stats }: { stats: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px border bg-border lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex flex-col-reverse justify-end bg-card px-4 py-3 max-lg:last:odd:col-span-2"
        >
          <dd className="mt-1 text-2xl font-bold tabular-nums">{stat.value}</dd>
          <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {stat.label}
          </dt>
        </div>
      ))}
    </dl>
  );
}

/** Section title with an optional hint and commands aligned to the right. */
export function SectionHeader({
  id,
  title,
  hint,
  actions,
}: {
  id?: string;
  title: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/** Gray bar that holds the search and filter fields of a list. */
export function Toolbar({ children, count }: { children: ReactNode; count?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border bg-secondary p-3 sm:flex-row sm:items-end">
      {children}
      {count !== undefined ? (
        <p className="text-sm whitespace-nowrap text-muted-foreground sm:ml-auto sm:pb-2.5">
          {count}
        </p>
      ) : null}
    </div>
  );
}

export function FilterField({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <label
        htmlFor={htmlFor}
        className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

export function recordCount(shown: number, total: number) {
  const unit = total === 1 ? "registro" : "registros";
  return shown === total ? `${total} ${unit}` : `${shown} de ${total} ${unit}`;
}

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("border bg-card px-4 py-5 text-sm text-muted-foreground", className)}>
      {children}
    </p>
  );
}

type Tone = "neutral" | "positive" | "warning" | "negative";
const TONES: Record<Tone, string> = {
  neutral: "border-border bg-secondary text-secondary-foreground",
  positive: "border-primary/30 bg-accent text-accent-foreground",
  warning: "border-warning-foreground/30 bg-warning text-warning-foreground",
  negative: "border-destructive/40 bg-background text-destructive",
};

/** Picks the tag color from the wording the screens already use for each situation. */
export function statusTone(label: string): Tone {
  const text = label.toLocaleLowerCase("pt-BR");
  if (/recusad|cancelad|atrasad|expirad/.test(text)) return "negative";
  if (/aguardando|pendente|restam|por mais|agendada|separação|a caminho|parcial/.test(text))
    return "warning";
  if (/aceit|aprovad|conclu|disponível|realizada|liberad|enviad|pront|respondeu|ativo/.test(text))
    return text.includes("indisponível") ? "neutral" : "positive";
  return "neutral";
}

export function StatusTag({
  children,
  tone,
  className,
}: {
  children: string;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-block border px-2 py-0.5 text-xs leading-5 font-semibold md:whitespace-nowrap",
        TONES[tone ?? statusTone(children)],
        className,
      )}
    >
      {children}
    </span>
  );
}

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  /** Extra classes for the cells of this column, such as a width. */
  className?: string;
  /** On phones, show the value alone, without the column name beside it. */
  bare?: boolean;
};

/**
 * Record list: a table with a header row on wide screens, and one labelled block per record
 * on phones, so nothing scrolls sideways.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  empty,
}: {
  caption: string;
  columns: Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
}) {
  if (!rows.length) return empty ? <EmptyState>{empty}</EmptyState> : null;
  return (
    <div className="border bg-card md:overflow-x-auto">
      <table className="w-full text-sm max-md:block">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-secondary max-md:hidden">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "h-9 border-b px-3 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase",
                  column.align === "right" && "text-right",
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y max-md:block">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="max-md:grid max-md:gap-2 max-md:p-3 md:hover:bg-secondary/60"
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-label={column.header}
                  className={cn(
                    "min-w-0 align-top break-words md:px-3 md:py-2.5",
                    column.bare
                      ? "max-md:block"
                      : "max-md:grid max-md:grid-cols-[6.5rem_minmax(0,1fr)] max-md:gap-3 max-md:before:pt-0.5 max-md:before:text-xs max-md:before:font-semibold max-md:before:text-muted-foreground max-md:before:uppercase max-md:before:content-[attr(data-label)]",
                    column.align === "right" && "md:text-right md:whitespace-nowrap",
                    column.className,
                  )}
                >
                  <div className="min-w-0">{column.cell(row)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Wrapper for the buttons of a table row. */
export function RowActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2 md:flex-nowrap md:justify-end">{children}</div>;
}
