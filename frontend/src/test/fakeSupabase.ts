/**
 * Cliente de Supabase falso para los tests de interfaz.
 *
 * No se invoca la base real: cada test declara qué devuelve cada tabla y cada RPC. El fake
 * entiende solo la forma de encadenado que usa la app (select/eq/in/order/limit/update/maybeSingle)
 * y registra las escrituras para poder afirmarlas.
 */

type Row = Record<string, unknown>

export type TableResponse = Row[] | { rows: Row[]; error: unknown }

export type FakeSupabaseConfig = {
  tables?: Record<string, TableResponse>
  rpcs?: Record<string, { data?: unknown; error?: unknown }>
  session?: { user: { id: string; email?: string | null } } | null
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>

function normalize(response: TableResponse | undefined): { rows: Row[]; error: unknown } {
  if (!response) return { rows: [], error: null }
  if (Array.isArray(response)) return { rows: response, error: null }
  return response
}

export function createFakeSupabase(config: FakeSupabaseConfig = {}) {
  const writes: { table: string; patch: Row }[] = []

  class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
    private filters: ((row: Row) => boolean)[] = []
    private take: number | null = null
    private patch: Row | null = null

    constructor(
      private readonly table: string,
      private readonly source: { rows: Row[]; error: unknown },
    ) {}

    select(): this {
      return this
    }

    eq(column: string, value: unknown): this {
      this.filters.push((row) => row[column] === value)
      return this
    }

    in(column: string, values: unknown[]): this {
      const allowed = new Set(values)
      this.filters.push((row) => allowed.has(row[column]))
      return this
    }

    order(): this {
      return this
    }

    limit(count: number): this {
      this.take = count
      return this
    }

    update(patch: Row): this {
      this.patch = patch
      return this
    }

    private matched(): Row[] {
      const rows = this.source.rows.filter((row) => this.filters.every((filter) => filter(row)))
      return this.take === null ? rows : rows.slice(0, this.take)
    }

    private result(): { data: unknown; error: unknown } {
      if (this.patch) {
        if (!this.source.error) writes.push({ table: this.table, patch: this.patch })
        return { data: null, error: this.source.error }
      }
      if (this.source.error) return { data: null, error: this.source.error }
      return { data: this.matched(), error: null }
    }

    maybeSingle(): Promise<{ data: unknown; error: unknown }> {
      const { data, error } = this.result()
      return Promise.resolve({ data: Array.isArray(data) ? (data[0] ?? null) : data, error })
    }

    single(): Promise<{ data: unknown; error: unknown }> {
      return this.maybeSingle()
    }

    then<TResult1 = { data: unknown; error: unknown }, TResult2 = never>(
      onfulfilled?:
        | ((value: { data: unknown; error: unknown }) => TResult1 | PromiseLike<TResult1>)
        | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ): PromiseLike<TResult1 | TResult2> {
      return Promise.resolve(this.result()).then(onfulfilled, onrejected)
    }
  }

  return {
    writes,
    from(table: string) {
      return new FakeQuery(table, normalize(config.tables?.[table]))
    },
    rpc(name: string) {
      const response = config.rpcs?.[name] ?? { data: [], error: null }
      return Promise.resolve({ data: response.data ?? null, error: response.error ?? null })
    },
    auth: {
      getSession: async () => ({ data: { session: config.session ?? null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: async () => ({ error: null }),
    },
  }
}
