export type Role = 'administrator' | 'analyst' | 'reviewer' | 'visitor';
export type User = { id: number; email: string; role: Role };
export type PageResult<T> = { items: T[]; total: number };
export type Framework = { id: number; name: string };
export type Criterion = {
  id: number; code: string; category: string; requirement: string; edited: boolean;
  quote: string; page: number; document_id: number; filename: string; framework: string;
};
export type DocumentRecord = {
  id: number; filename: string; framework: string; status: string; extractor: string;
  size_bytes: number; error: string | null; created_at: string;
};
export type Classification = 'overlap' | 'partial' | 'unique';
export type Mapping = {
  id: number; left: Criterion; right: Criterion; score: number; method: string;
  suggestion: Classification; status: string; classification: Classification | null; note: string | null;
};
export type Analytics = {
  documents: number; criteria: number; approved: number; pending: number;
  extraction_f1: number | null; categories: { name: string; count: number }[];
  quality: Record<string, number>; frameworks: Framework[]; matrix: { a: number; b: number; count: number }[];
};
export type Evaluation = { run: string; method: string; metric: string; value: number };

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail :
      Array.isArray(body?.detail) ? body.detail.map((item: { msg: string }) => item.msg).join(' ') :
        `Request failed (${response.status}).`);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function json(method: string, value: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
}

export function query(values: Record<string, string | number>) {
  return '?' + new URLSearchParams(Object.entries(values).map(([key, value]) => [key, String(value)]));
}

export function percent(value: number) {
  return new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(value);
}

export const categories = ['Access control', 'Audit', 'Data protection', 'Governance', 'Incident response', 'Other'];
export const classifications = ['overlap', 'partial', 'unique'] as const;
