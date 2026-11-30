// @ts-check
// „Budżet miesiąca” (Kolekcja, since 345, no migration): the owner's monthly amount for buying
// missing volumes (app_preferences `collector_budget`, grosze), what the copies of this month cost
// (price paid, the day of the copy, else the day it was written; Polish calendar month), and which
// missing volumes with an offer now still fit the rest, in the order of „Oferty teraz”. Buying side
// only: never a cost of selling or a profit.
import { warsawDay } from './collector-value.mjs';

/** @typedef {import('./sqlite-catalog-repository.mjs').SqliteCatalogRepository} Repo */

export const BUDGET_KEY = 'collector_budget';
/** The highest monthly budget, 100 000 zł in grosze. */
export const MAX_BUDGET = 10_000_000;
/** How many volumes the plan names at most. */
export const PLAN_SIZE = 6;

/** @param {string} code @returns {never} */
function fail(code) {
  throw Object.assign(new Error(code), { statusCode: 400 });
}

/** @param {Repo} repository @returns {number | null} */
export function readBudget(repository) {
  const row = /** @type {any} */ (
    repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(BUDGET_KEY)
  );
  if (!row) return null;
  try {
    const value = Number(JSON.parse(String(row.value_json))?.monthly);
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Sets (grosze) or clears (null, 0, empty) the monthly budget.
 * @param {Repo} repository @param {unknown} monthly
 */
export function setBudget(repository, monthly, { now = () => new Date() } = {}) {
  if (monthly === null || monthly === undefined || monthly === '' || Number(monthly) === 0) {
    repository.database.prepare('DELETE FROM app_preferences WHERE key=?').run(BUDGET_KEY);
    return { monthly: null };
  }
  const value = Number(monthly);
  if (!Number.isInteger(value) || value < 1 || value > MAX_BUDGET) fail('INVALID_BUDGET');
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(BUDGET_KEY, JSON.stringify({ monthly: value }), now().toISOString());
  return { monthly: value };
}

/**
 * What the copies of the given Polish calendar month („2026-11”) cost.
 * @param {Repo} repository @param {string} month
 */
export function spentInMonth(repository, month) {
  const rows = /** @type {any[]} */ (
    repository.database
      .prepare(
        'SELECT price_paid AS price, acquired_on AS day, created_at AS createdAt FROM collector_copies WHERE price_paid IS NOT NULL AND price_paid > 0',
      )
      .all()
  );
  let spent = 0;
  let copies = 0;
  for (const row of rows) {
    const day = row.day ? String(row.day) : warsawDay(new Date(String(row.createdAt)));
    if (!day.startsWith(month)) continue;
    spent += Number(row.price);
    copies += 1;
  }
  return { spent, copies };
}

/**
 * The plan for the rest of the budget: hunt rows (already in the order of „Oferty teraz”) whose
 * cheapest offer still fits, each book once. Pure (tested).
 * @param {any[]} items @param {number} left
 */
export function budgetPlan(items, left) {
  const plan = [];
  let rest = left;
  for (const item of items) {
    if (plan.length >= PLAN_SIZE) break;
    const price = Number(item.cheapest?.price);
    if (!Number.isFinite(price) || price <= 0 || price > rest) continue;
    rest -= price;
    plan.push({
      volumeId: item.volumeId,
      collectionId: item.collectionId,
      collection: item.collection,
      number: item.number,
      title: item.title,
      price,
      url: item.cheapest.url,
      deal: Number(item.cheapest.saving) > 0 || Boolean(item.inBudget),
    });
  }
  return { plan, total: left - rest };
}

/**
 * „Budżet miesiąca” for „Braki”: null without a budget.
 * @param {Repo} repository @param {any[]} items hunt rows
 */
export function collectorBudget(repository, items, { at = Date.now() } = {}) {
  const monthly = readBudget(repository);
  if (monthly == null) return null;
  const month = warsawDay(new Date(at)).slice(0, 7);
  const { spent, copies } = spentInMonth(repository, month);
  const left = Math.max(0, monthly - spent);
  return { monthly, month, spent, copies, left, ...budgetPlan(items, left) };
}
