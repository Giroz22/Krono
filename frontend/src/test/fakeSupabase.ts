/**
 * Cliente de Supabase falso para los tests de interfaz.
 *
 * No se invoca la base real: cada test declara qué devuelve cada tabla y cada RPC. El fake
 * entiende solo la forma de encadenado que usa la app (select/eq/neq/in/order/limit/update/
 * maybeSingle) y registra las escrituras y las lecturas para poder afirmarlas: una interfaz que
 * no debe consultar algo no se prueba con su resultado, se prueba con la lista de pedidos. También
 * expone `channel`, un canal de Realtime que se suscribe al instante: las pantallas que escuchan
 * cambios se montan sin tocar la red.
 */

type Row = Record<string, unknown>

export type TableResponse = Row[] | { rows: Row[]; error: unknown }

export type FakeSupabaseConfig = {
  tables?: Record<string, TableResponse>
  rpcs?: Record<string, { data?: unknown; error?: unknown }>
  session?: { user: { id: string; email?: string | null } } | null
  /** Respuesta de `auth.updateUser` (contraseña provisoria). */
  updateUser?: { error?: unknown } | null
  /** Error que devuelve cualquier subida a Storage, para probar el fallo de red. */
  storageError?: { message: string } | null
  /**
   * Estado que reporta el canal de Realtime al suscribirse. Por defecto `SUBSCRIBED` (todo en vivo);
   * con `CHANNEL_ERROR` se prueba la pantalla que degrada al latido y tiene que decirlo.
   */
  realtimeStatus?: string
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>

function normalize(response: TableResponse | undefined): { rows: Row[]; error: unknown } {
  if (!response) return { rows: [], error: null }
  if (Array.isArray(response)) return { rows: response, error: null }
  return response
}

export function createFakeSupabase(config: FakeSupabaseConfig = {}) {
  const writes: { table: string; patch: Row }[] = []
  /*
   * Lecturas pedidas, en orden. No alcanza con mirar los resultados: una pantalla puede pedir una
   * tabla y no mostrarla, y lo que hay que poder afirmar es que **no la pidió** (un apartado que no
   * consulta los datos de otro).
   */
  const reads: { table: string }[] = []
  const rpcCalls: { name: string; args: unknown }[] = []
  const uploads: { bucket: string; path: string; file: unknown; options: unknown }[] = []
  const removals: { bucket: string; paths: string[] }[] = []
  const updateUserCalls: unknown[] = []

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

    neq(column: string, value: unknown): this {
      this.filters.push((row) => row[column] !== value)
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

  const channels: string[] = []

  return {
    writes,
    reads,
    rpcCalls,
    uploads,
    removals,
    updateUserCalls,
    channels,
    /** Canal de Realtime de mentira: encadenable, se suscribe al instante y se puede quitar. */
    channel(name: string) {
      channels.push(name)
      const api = {
        on: () => api,
        subscribe(callback?: (status: string) => void) {
          callback?.(config.realtimeStatus ?? 'SUBSCRIBED')
          return api
        },
      }
      return api
    },
    removeChannel: async () => 'ok',
    from(table: string) {
      reads.push({ table })
      return new FakeQuery(table, normalize(config.tables?.[table]))
    },
    rpc(name: string, args?: unknown) {
      rpcCalls.push({ name, args })
      const response = config.rpcs?.[name] ?? { data: [], error: null }
      return Promise.resolve({ data: response.data ?? null, error: response.error ?? null })
    },
    auth: {
      updateUser: async (attributes: unknown) => {
        updateUserCalls.push(attributes)
        return { data: { user: null }, error: config.updateUser?.error ?? null }
      },
      getSession: async () => ({ data: { session: config.session ?? null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: async () => ({ error: null }),
    },
    storage: {
      from(bucket: string) {
        return {
          // Misma forma que Supabase: la URL pública se arma con el bucket y la ruta guardada.
          getPublicUrl: (path: string) => ({
            data: {
              publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${path}`,
            },
          }),
          upload: async (path: string, file: unknown, options?: unknown) => {
            if (config.storageError) return { data: null, error: config.storageError }
            uploads.push({ bucket, path, file, options })
            return { data: { path, id: path, fullPath: `${bucket}/${path}` }, error: null }
          },
          remove: async (paths: string[]) => {
            removals.push({ bucket, paths })
            return { data: paths.map((name) => ({ name })), error: null }
          },
        }
      },
    },
  }
}
