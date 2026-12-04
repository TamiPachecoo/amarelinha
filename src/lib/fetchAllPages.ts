const PAGE_SIZE = 500

/** The query must have a stable order ending in a unique key. */
export async function fetchAllPages<Row, Failure>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: Failure | null }>
): Promise<{ data: Row[] | null; error: Failure | null }> {
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error || !data) return { data: null, error }
    rows.push(...data)
    if (data.length < PAGE_SIZE) return { data: rows, error: null }
  }
}
