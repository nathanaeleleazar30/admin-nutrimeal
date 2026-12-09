const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function safeInt(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function formatIdr(num) {
  return `Rp ${Math.round(Number(num) || 0).toLocaleString('id-ID')}`;
}

function prepareEligibleMeals(rawMeals, tastePreference = 'Semua') {
  const tasteLower = String(tastePreference || 'Semua').trim().toLowerCase();
  const eligible = [];

  for (const m of rawMeals || []) {
    const isAvail = m.is_available === 1 || m.is_available === true || m.is_available === '1';
    if (!isAvail) continue;

    const stock = safeInt(m.stock_quantity, 100);
    if (stock <= 0) continue;

    const spicy = String(m.spicy_level || m.spicyLevel || 'Tidak Pedas').trim();
    const spicyLower = spicy.toLowerCase();
    const isVeg = Boolean(m.is_vegetarian === 1 || m.is_vegetarian === true);

    if (tasteLower === 'tidak pedas' && spicyLower === 'pedas') continue;
    if (tasteLower === 'pedas' && spicyLower === 'tidak pedas') continue;
    if (tasteLower === 'vegetarian' && !isVeg) continue;

    const basePrice = safeInt(m.price, 0);
    const disc = safeInt(m.discount_percent ?? m.discountPercent, 0);
    const effPrice =
      disc > 0
        ? Math.max(100, Math.round(basePrice * (1 - disc / 100)))
        : Math.max(100, basePrice || 1000);

    eligible.push({
      ...m,
      stock_quantity: stock,
      calories: safeInt(m.calories, 400),
      effective_price: effPrice,
    });
  }

  return eligible;
}

function validateAndHydrateTier({ aiTier, tierKey, mealById, eligibleMeals, pax, budget }) {
  const defaults = {
    hemat: {
      id: 'pkg-hemat',
      name: 'Paket Hemat & Pas',
      tagline: 'Pilihan ekonomis dengan gizi lengkap dan higienis',
      badge: 'Paling Hemat',
      badge_color: '#10B981',
    },
    seimbang: {
      id: 'pkg-seimbang',
      name: 'Paket Seimbang & Populer',
      tagline: 'Kombinasi ideal variasi menu, nutrisi seimbang, dan harga terjangkau',
      badge: 'Rekomendasi AI',
      badge_color: '#0284C7',
    },
    premium: {
      id: 'pkg-premium',
      name: 'Paket Premium & Mewah',
      tagline: 'Memaksimalkan anggaran untuk sajian terbaik dan kaya protein',
      badge: 'Maksimal & Mewah',
      badge_color: '#D97706',
    },
  };

  const meta = defaults[tierKey];
  const rawItems = Array.isArray(aiTier?.items) ? aiTier.items : [];
  const qtyById = new Map();

  for (const it of rawItems) {
    const id = String(it?.meal_id || '').trim();
    const meal = mealById.get(id);
    if (!meal) continue;
    const reqQty = Math.max(0, safeInt(it?.quantity ?? it?.qty, 0));
    if (reqQty <= 0) continue;
    const prev = qtyById.get(id) || 0;
    const capped = Math.min(meal.stock_quantity, prev + reqQty);
    if (capped > 0) qtyById.set(id, capped);
  }

  if (qtyById.size === 0) return null;

  let currentQty = Array.from(qtyById.values()).reduce((a, b) => a + b, 0);
  let currentCost = Array.from(qtyById.entries()).reduce(
    (sum, [id, q]) => sum + mealById.get(id).effective_price * q,
    0
  );

  // Perbaiki jika porsi melebihi pax
  if (currentQty > pax) {
    const entries = Array.from(qtyById.entries()).sort(
      (a, b) => mealById.get(b[0]).effective_price - mealById.get(a[0]).effective_price
    );
    for (const [id] of entries) {
      while (currentQty > pax && (qtyById.get(id) || 0) > 0) {
        qtyById.set(id, qtyById.get(id) - 1);
        currentQty -= 1;
        currentCost -= mealById.get(id).effective_price;
      }
      if (qtyById.get(id) === 0) qtyById.delete(id);
      if (currentQty <= pax) break;
    }
  }

  // Perbaiki jika porsi kurang dari pax
  if (currentQty < pax) {
    const sortedByPrice = [...eligibleMeals].sort((a, b) => a.effective_price - b.effective_price);
    for (const m of sortedByPrice) {
      while (currentQty < pax) {
        const cur = qtyById.get(m.id) || 0;
        if (cur >= m.stock_quantity) break;
        if (currentCost + m.effective_price > budget) break;
        qtyById.set(m.id, cur + 1);
        currentQty += 1;
        currentCost += m.effective_price;
      }
      if (currentQty >= pax) break;
    }
  }

  // Jika masih melebihi budget, tukar porsi termahal dengan menu termurah yang muat budget
  if (currentQty === pax && currentCost > budget) {
    const cheapest = [...eligibleMeals].sort((a, b) => a.effective_price - b.effective_price)[0];
    if (!cheapest) return null;

    let guard = 0;
    while (currentCost > budget && guard < pax * 2) {
      guard += 1;
      const expensiveEntry = Array.from(qtyById.entries())
        .filter(([id, q]) => q > 0 && id !== cheapest.id)
        .sort((a, b) => mealById.get(b[0]).effective_price - mealById.get(a[0]).effective_price)[0];
      if (!expensiveEntry) break;
      const [expId] = expensiveEntry;
      const cheapQty = qtyById.get(cheapest.id) || 0;
      if (cheapQty >= cheapest.stock_quantity) break;
      qtyById.set(expId, qtyById.get(expId) - 1);
      if (qtyById.get(expId) <= 0) qtyById.delete(expId);
      qtyById.set(cheapest.id, cheapQty + 1);
      currentCost =
        currentCost - mealById.get(expId).effective_price + cheapest.effective_price;
    }
  }

  if (currentQty !== pax || currentCost > budget) {
    return null;
  }

  const items = [];
  let totalCalories = 0;
  for (const [id, quantity] of qtyById.entries()) {
    if (quantity <= 0) continue;
    const meal = mealById.get(id);
    totalCalories += quantity * meal.calories;
    items.push({
      meal,
      quantity,
      unit_price: meal.effective_price,
      total_price: quantity * meal.effective_price,
    });
  }

  if (items.length === 0) return null;
  items.sort((a, b) => b.quantity - a.quantity);

  return {
    id: meta.id,
    name: String(aiTier?.name || meta.name).trim().slice(0, 80),
    tier: tierKey,
    tagline: String(aiTier?.tagline || meta.tagline).trim().slice(0, 220),
    ai_reason: String(aiTier?.tagline || '').trim() || undefined,
    badge: meta.badge,
    badge_color: meta.badge_color,
    total_cost: currentCost,
    price_per_pax: Math.round(currentCost / pax),
    budget_remaining: Math.max(0, budget - currentCost),
    avg_calories: Math.round(totalCalories / pax),
    items,
  };
}

async function generateWithGemini({
  meals,
  eventType,
  pax,
  budget,
  tastePreference,
  notes = null,
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum diset.');
  }

  const eligibleMeals = prepareEligibleMeals(meals, tastePreference);
  if (eligibleMeals.length === 0) {
    return {
      success: false,
      statusCode: 422,
      message: `Tidak ditemukan menu yang sesuai dengan batasan rasa '${tastePreference}'. Silakan coba pilih preferensi rasa lain.`,
    };
  }

  const totalStock = eligibleMeals.reduce((acc, m) => acc + m.stock_quantity, 0);
  if (totalStock < pax) {
    return {
      success: false,
      statusCode: 422,
      message: `Total stok menu yang tersedia (${totalStock} porsi) tidak mencukupi untuk jumlah pesanan (${pax} porsi).`,
    };
  }

  const minUnitPrice = Math.min(...eligibleMeals.map((m) => m.effective_price));
  const minBudgetRequired = minUnitPrice * pax;
  if (budget < minBudgetRequired) {
    return {
      success: false,
      statusCode: 422,
      message: `Anggaran ${formatIdr(budget)} tidak mencukupi. Estimasi biaya minimum untuk ${pax} porsi adalah ${formatIdr(minBudgetRequired)}.`,
    };
  }

  const mealCatalogForPrompt = eligibleMeals.slice(0, 40).map((m) => ({
    id: m.id,
    name: m.name,
    category: m.category,
    price: m.effective_price,
    calories: m.calories,
    spicy_level: m.spicy_level || 'Tidak Pedas',
    is_vegetarian: Boolean(m.is_vegetarian),
    event_tags: m.event_tags || '',
    stock: m.stock_quantity,
  }));

  const prompt = `Kamu adalah ahli gizi & perencana katering AI untuk NutriMeal Catering.
Buatkan 3 rekomendasi paket katering ("hemat", "seimbang", "premium") dari katalog menu berikut.

Kebutuhan Pelanggan:
- Jenis Acara: ${eventType}
- Jumlah Peserta (pax): ${pax} porsi (TOTAL quantity tiap paket WAJIB tepat = ${pax})
- Anggaran Maksimal: Rp ${budget} (TOTAL biaya tiap paket WAJIB <= ${budget})
- Preferensi Rasa: ${tastePreference}
${notes ? `- Catatan Tambahan: ${notes}` : ''}

Katalog Menu Tersedia (JSON):
${JSON.stringify(mealCatalogForPrompt)}

Aturan Ketat:
1. Hanya gunakan "id" menu yang ada di katalog di atas.
2. Untuk SETIAP tier ("hemat", "seimbang", "premium"), jumlah seluruh "quantity" pada "items" WAJIB tepat sama dengan ${pax}.
3. Untuk SETIAP tier, total harga (sum(price * quantity)) WAJIB <= ${budget}, dan tiap menu tidak melebihi "stock".
4. "hemat": utamakan biaya paling efisien dan variatif bila memungkinkan.
5. "seimbang": utamakan keseimbangan nutrisi, kecocokan acara, dan variasi 2-3 menu bila pax >= 6.
6. "premium": maksimalkan anggaran untuk sajian terbaik / kaya protein (Daging/Seafood/Ikan) sesuai acara.
7. Tulis "tagline" yang natural, personal, dan informatif dalam Bahasa Indonesia (maksimal 1 kalimat) menjelaskan kenapa kombinasi menu tersebut cocok untuk acara "${eventType}".

Kembalikan HANYA JSON valid dengan struktur persis seperti ini:
{
  "hemat": {
    "name": "Paket Hemat & Pas",
    "tagline": "...",
    "items": [{ "meal_id": "...", "quantity": 10 }]
  },
  "seimbang": {
    "name": "Paket Seimbang & Populer",
    "tagline": "...",
    "items": [{ "meal_id": "...", "quantity": 5 }]
  },
  "premium": {
    "name": "Paket Premium & Mewah",
    "tagline": "...",
    "items": [{ "meal_id": "...", "quantity": 5 }]
  }
}`;

  const modelName = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  let apiData;
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini HTTP ${resp.status}: ${errText}`);
    }
    apiData = await resp.json();
  } finally {
    clearTimeout(timeout);
  }

  const rawText = apiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) {
    throw new Error('Respons Gemini kosong.');
  }

  const cleanJsonText = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const parsed = JSON.parse(cleanJsonText);
  const mealById = new Map(eligibleMeals.map((m) => [String(m.id), m]));

  const packages = [];
  for (const tierKey of ['hemat', 'seimbang', 'premium']) {
    const validated = validateAndHydrateTier({
      aiTier: parsed?.[tierKey],
      tierKey,
      mealById,
      eligibleMeals,
      pax,
      budget,
    });
    if (validated) {
      packages.push(validated);
    }
  }

  if (packages.length === 0) {
    throw new Error('Tidak ada paket valid yang lolos validasi anggaran/porsi dari Gemini.');
  }

  return {
    success: true,
    data: {
      event_type: eventType,
      pax,
      budget,
      taste_preference: tastePreference,
      engine: `gemini (${modelName})`,
      packages_count: packages.length,
      packages,
    },
  };
}

module.exports = {
  generateWithGemini,
};
