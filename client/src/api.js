export const base = "/matches/demo"
export const origin = (
  import.meta.env.VITE_API_ORIGIN || location.origin
).replace(/\/$/, "")

export async function api(path, body) {

  const token = sessionStorage.getItem("token")

  const res = await fetch(origin + "/api" + path, {
    method: body ? "POST" : "GET",
    signal: AbortSignal.timeout(path === base && !body ? 75000 : 12000),
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: JSON.stringify(body),
  })

  const data = await res.json().catch(() => null)
  
  if (!res.ok || !data) {
    if (res.status === 401 && token) {
      sessionStorage.removeItem("token")
      window.dispatchEvent(new Event("expired"))
    }
    throw Error(
      data?.message ||
      "Request failed (" + res.status + "). Check your connection.",
    )
  }
  return data
}
