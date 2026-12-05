const routesEndpoint = "https://routes.googleapis.com/directions/v2:computeRoutes"
const pickupAddress = "Rua Ramon Pedra, 91, Central, CEP 35670-000"

async function deliveryDistance(req, res) {
  res.setHeader("Cache-Control", "no-store")
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST")
    return res.status(405).json({ error: "Método não permitido." })
  }

  const authorization = req.headers.authorization
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Entre novamente para calcular a distância." })
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY
  const googleKey = process.env.GOOGLE_MAPS_ROUTES_API_KEY
  if (!supabaseUrl || !supabaseKey || !googleKey) {
    return res.status(503).json({ error: "O cálculo de distância ainda não está configurado." })
  }

  try {
    const user = await fetch(new URL("/auth/v1/user", supabaseUrl), {
      headers: { apikey: supabaseKey, Authorization: authorization },
      signal: AbortSignal.timeout(5000),
    })
    if (user.status === 401 || user.status === 403) {
      return res.status(401).json({ error: "Entre novamente para calcular a distância." })
    }
    if (!user.ok) throw new Error("Falha na validação da sessão")

    const addresses = req.body?.addresses
    if (!Array.isArray(addresses) || addresses.length === 0 || addresses.length > 100 ||
      addresses.some((address) => typeof address !== "string" || !address.trim() || address.length > 500)) {
      return res.status(400).json({ error: "Selecione de 1 a 100 endereços válidos para a rota." })
    }

    let distanceMeters = 0
    // Google Routes accepts up to 25 intermediate waypoints per request.
    const stopsPerRequest = 26
    const signal = AbortSignal.timeout(15000)
    for (let start = 0; start < addresses.length; start += stopsPerRequest) {
      const stops = addresses.slice(start, start + stopsPerRequest)
      const origin = start === 0 ? pickupAddress : addresses[start - 1]
      const route = await fetch(routesEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": googleKey,
          "X-Goog-FieldMask": "routes.distanceMeters",
        },
        signal,
        body: JSON.stringify({
          origin: { address: origin },
          destination: { address: stops[stops.length - 1] },
          intermediates: stops.slice(0, -1).map((address) => ({ address })),
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_UNAWARE",
          regionCode: "BR",
        }),
      })
      if (!route.ok) {
        if (route.status === 400 || route.status === 404) {
          return res.status(422).json({ error: "O Google Maps não encontrou a rota. Confira os endereços selecionados." })
        }
        throw new Error("Falha no Google Routes")
      }
      const { routes } = await route.json()
      if (!Number.isFinite(routes?.[0]?.distanceMeters)) {
        return res.status(422).json({ error: "O Google Maps não encontrou a rota. Confira os endereços selecionados." })
      }
      distanceMeters += routes[0].distanceMeters
    }
    return res.status(200).json({ distanceMeters })
  } catch {
    return res.status(502).json({ error: "Não foi possível calcular a distância agora. Tente novamente." })
  }
}

export default deliveryDistance
