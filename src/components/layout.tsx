import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type CrumbTo =
  | "/produtor"
  | "/produtor/cotacoes"
  | "/produtor/pedidos"
  | "/produtor/estoque"
  | "/empresa"
  | "/empresa/visitas"
  | "/empresa/pedidos"
  | "/empresa/configuracoes"
  | "/assistente"
  | "/conta";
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
              <Link
                to={crumb.to}
                className="truncate rounded-sm underline-offset-4 hover:text-foreground hover:underline"
              >
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate text-foreground" aria-current="page">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Compact operational header: where you are, the title with its context, commands on the right. */
export function PageHeader({
  trail,
  contextLabel,
  title,
  summary,
  actions,
}: {
  trail: Crumb[];
  contextLabel?: ReactNode;
  title: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header>
      <Trail trail={trail} />
      <div className="mt-1.5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold break-words">{title}</h1>
          {contextLabel || summary ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {contextLabel}
              {contextLabel && summary ? " · " : null}
              {summary}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

/** Row of indicators on one line: figure and label side by side, separated by hairlines. */
export function StatStrip({
  stats,
}: {
  stats: { label: string; value: ReactNode; attention?: boolean }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-xs sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex flex-col-reverse justify-end gap-1 bg-card px-4 py-3 max-sm:last:odd:col-span-2"
        >
          <dd
            className={cn(
              "flex items-center gap-2 text-[26px] leading-8 font-[550] tracking-tight tabular-nums",
            )}
          >
            {stat.value}
            {stat.attention ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warning px-2 py-0.5 text-xs leading-4 font-medium tracking-normal text-warning-foreground">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-caution" />
                Pendente
              </span>
            ) : null}
          </dd>
          <dt className="text-xs text-muted-foreground">{stat.label}</dt>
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
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/** White surface that groups one subject of a settings or detail screen. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border bg-card p-4 shadow-xs sm:p-5", className)}>
      {children}
    </div>
  );
}

export type TabItem<T extends string> = { key: T; label: string; count?: number };

/** Underlined tabs with counters, for the queues or subjects of one screen. */
export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: TabItem<T>[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={cn(
              "relative -mb-px flex h-10 shrink-0 cursor-pointer items-center gap-2 px-3 text-sm whitespace-nowrap text-muted-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:bg-primary after:transition-transform after:duration-200 after:ease-out hover:text-foreground focus-visible:bg-accent focus-visible:outline-hidden",
              active && "font-medium text-foreground after:scale-x-100",
            )}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span
                className={cn(
                  "min-w-5 rounded-full bg-accent px-1.5 text-center text-xs leading-5 text-muted-foreground tabular-nums",
                  active && "bg-primary/10 text-primary",
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Bar that holds the search, the filters and the record count of a list. */
export function Toolbar({ children, count }: { children: ReactNode; count?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted px-3 py-3 sm:flex-row sm:items-end">
      {children}
      {count !== undefined ? (
        <p className="text-xs whitespace-nowrap text-muted-foreground sm:ml-auto sm:pb-2">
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
      <label htmlFor={htmlFor} className="block text-xs text-muted-foreground">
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
    <p
      className={cn(
        "rounded-xl border border-dashed bg-muted px-4 py-5 text-sm text-muted-foreground",
        className,
      )}
    >
      {children}
    </p>
  );
}

type Tone = "neutral" | "positive" | "warning" | "negative";
/** Color lives only in the small marker; the wording stays in the text color. */
const TONES: Record<Tone, string> = {
  neutral: "bg-input",
  positive: "bg-positive",
  warning: "bg-caution",
  negative: "bg-destructive",
};

/** Picks the marker color from the wording the screens already use for each situation. */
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
        "inline-flex max-w-full items-center gap-1.5 rounded-full border bg-card py-0.5 pr-2.5 pl-2 text-xs leading-5 font-medium whitespace-nowrap",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", TONES[tone ?? statusTone(children)])}
      />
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
    <div className="overflow-hidden rounded-xl border bg-card shadow-xs md:overflow-x-auto">
      <table className="w-full text-sm max-md:block">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted max-md:hidden">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "h-10 border-b px-4 text-left text-xs font-medium whitespace-nowrap text-muted-foreground",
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
              className="transition-colors duration-150 max-md:grid max-md:gap-2 max-md:p-4 md:hover:bg-muted"
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-label={column.header}
                  className={cn(
                    "min-w-0 align-middle break-words md:px-4 md:py-2.5",
                    column.bare
                      ? "max-md:block"
                      : "max-md:grid max-md:grid-cols-[6.5rem_minmax(0,1fr)] max-md:gap-3 max-md:before:pt-0.5 max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]",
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
