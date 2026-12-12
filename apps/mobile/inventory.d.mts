import type { MovementInput, Product } from '@ferrecontrol/domain';
export type CountRow = { product: Product; cantidad: number };
export function canonicalBase(base: string): string;
export function storageKeyForBase(base: string): string;
export function conflictMessage(error: { code?: string; message?: string }): string;
export function addBarcode(count: CountRow[], catalog: Product[], barcode: string): CountRow[];
export function syncQueue(getQueue: () => MovementInput[], saveQueue: (next: MovementInput[]) => Promise<void>, send: (movement: MovementInput) => Promise<void>): Promise<{ conflict: boolean; error?: unknown }>;
