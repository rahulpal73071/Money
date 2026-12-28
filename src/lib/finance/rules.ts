import type { Category, PaymentMethod, Transaction } from "./types";

export interface SmartRule {
  id: string;
  name: string;
  match_pattern: string;
  match_type: "contains" | "exact" | "starts_with";
  suggested_category_id: string | null;
  suggested_payment_method: string | null;
  is_active: boolean;
}

const INDIA_KEYWORD_MAP: Array<{ keywords: string[]; categoryHint: string; method?: PaymentMethod }> = [
  { keywords: ["swiggy", "zomato", "zepto cafe", "eatsure", "starbucks", "cafe", "restaurant", "dinner", "lunch"], categoryHint: "dining" },
  { keywords: ["bigbasket", "blinkit", "instamart", "dmart", "zepto", "milk", "grocery", "groceries", "vegetables", "dairy"], categoryHint: "groceries" },
  { keywords: ["rent", "maintenance", "nobroker", "society"], categoryHint: "rent" },
  { keywords: ["bescom", "tata power", "adani electricity", "electricity", "gas", "indane", "hp gas", "bharat gas", "water bill"], categoryHint: "electricity" },
  { keywords: ["jiofiber", "airtel", "act fibernet", "broadband", "wifi", "wi-fi"], categoryHint: "internet" },
  { keywords: ["recharge", "jio prepaid", "vi ", "mobile"], categoryHint: "mobile" },
  { keywords: ["petrol", "diesel", "hpcl", "bpcl", "indianoil", "shell", "fuel"], categoryHint: "petrol" },
  { keywords: ["uber", "ola", "rapido", "metro", "irctc", "auto", "cab", "fastag"], categoryHint: "metro" },
  { keywords: ["apollo", "pharmeasy", "1mg", "medplus", "hospital", "doctor", "pharmacy", "medical"], categoryHint: "medical" },
  { keywords: ["cult.fit", "gym", "fitness"], categoryHint: "gym" },
  { keywords: ["netflix", "spotify", "youtube", "hotstar", "prime", "apple one", "subscription"], categoryHint: "subscriptions" },
  { keywords: ["amazon", "flipkart", "myntra", "ajio", "nykaa", "shopping"], categoryHint: "shopping" },
  { keywords: ["emi", "loan"], categoryHint: "loan" },
  { keywords: ["sip", "zerodha", "groww", "kuvera", "mutual fund", "ppf", "nps"], categoryHint: "mutual" },
];

export function suggestCategoryAndMethod(params: {
  text: string;
  categories: Category[];
  rules: SmartRule[];
  recentTransactions: Transaction[];
}): { categoryId: string | null; paymentMethod: PaymentMethod | null; source: string | null } {
  const query = params.text.trim().toLowerCase();
  if (!query) return { categoryId: null, paymentMethod: null, source: null };

  // 1. User-defined smart rules take highest priority
  for (const rule of params.rules) {
    if (!rule.is_active || !rule.match_pattern) continue;
    const pat = rule.match_pattern.toLowerCase();
    const matched =
      rule.match_type === "exact"
        ? query === pat
        : rule.match_type === "starts_with"
          ? query.startsWith(pat)
          : query.includes(pat);
    if (matched) {
      return {
        categoryId: rule.suggested_category_id,
        paymentMethod: (rule.suggested_payment_method as PaymentMethod) ?? null,
        source: `Rule: ${rule.name}`,
      };
    }
  }

  // 2. Historical transaction match
  for (const tx of params.recentTransactions) {
    if (!tx.category_id) continue;
    const target = `${tx.merchant_name} ${tx.description}`.toLowerCase();
    if (target && (target.includes(query) || query.includes(tx.merchant_name.toLowerCase()) && tx.merchant_name.length > 2)) {
      return {
        categoryId: tx.category_id,
        paymentMethod: tx.payment_method,
        source: "Previous transaction",
      };
    }
  }

  // 3. India-first built-in merchant heuristics
  for (const entry of INDIA_KEYWORD_MAP) {
    if (entry.keywords.some((kw) => query.includes(kw))) {
      const cat = params.categories.find((c) =>
        c.name.toLowerCase().includes(entry.categoryHint)
      );
      if (cat) {
        return {
          categoryId: cat.id,
          paymentMethod: entry.method ?? null,
          source: "Smart suggestion",
        };
      }
    }
  }

  return { categoryId: null, paymentMethod: null, source: null };
}
