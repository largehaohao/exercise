export type DbStatus = { ok: true } | { ok: false; message: string }

export function dbUnavailableMessage(err: unknown): string {
  const detail = err instanceof Error ? err.message : String(err)
  return `本地数据库不可用：${detail}。只读查看受限，修改操作已禁用。`
}
