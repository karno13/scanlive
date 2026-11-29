// @ts-check
// Numbered parameters (?1, ?2 …) with positional values work in node:sqlite of Node 24+, but Node 22
// (the CI) treats them as named and fails with „column index out of range”. Statements of the
// catalogue that use them are rewritten once, when prepared: every ?N becomes ? and the values are
// passed in the order the placeholders appear (?1 used three times = the first value three times).
// Plain ? statements are untouched; in a mixed one a plain ? is the number after the largest so far
// (as in SQLite). A ? inside a quoted SQL string is never a placeholder here.

/**
 * The SQL with plain ? and, for each of them, which value (0-based) it takes; null when the SQL has
 * no numbered placeholder. Pure (tested).
 * @param {string} sql
 * @returns {{ sql: string, order: number[] } | null}
 */
export function numberedToPositional(sql) {
  /** @type {number[]} */
  const order = [];
  let out = '';
  let quote = '';
  let numbered = false;
  // SQLite: a plain ? takes the number after the largest one used so far.
  let largest = 0;
  for (let at = 0; at < sql.length; at += 1) {
    const char = sql[at];
    if (quote) {
      out += char;
      if (char === quote) quote = '';
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      out += char;
      continue;
    }
    if (char === '?') {
      const digits = /^\d+/.exec(sql.slice(at + 1));
      const number = digits ? Number(digits[0]) : largest + 1;
      if (digits) {
        numbered = true;
        at += digits[0].length;
      }
      largest = Math.max(largest, number);
      order.push(number - 1);
      out += '?';
      continue;
    }
    out += char;
  }
  return numbered ? { sql: out, order } : null;
}

/**
 * Wraps database.prepare so a statement with numbered placeholders takes its values in the order
 * of the placeholders. Everything else of the statement is the original one.
 * @param {import('node:sqlite').DatabaseSync} database
 */
export function supportNumberedParameters(database) {
  const prepare = database.prepare.bind(database);
  // @ts-ignore — same signature, the statement is proxied only when it needs it.
  database.prepare = (/** @type {string} */ sql) => {
    const plan = numberedToPositional(String(sql));
    if (!plan) return prepare(sql);
    const statement = prepare(plan.sql);
    const map = (/** @type {any[]} */ values) => plan.order.map((index) => values[index]);
    return new Proxy(statement, {
      get(target, key) {
        if (key === 'get' || key === 'all' || key === 'run' || key === 'iterate')
          return (/** @type {any[]} */ ...values) =>
            /** @type {any} */ (target)[key](...map(values));
        const value = /** @type {any} */ (target)[key];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  return database;
}
