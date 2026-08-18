/**
 * Novara Build Group — Lead Scraper (Sprint 1)
 * Uses Google Places API (New) v2
 * Covers residential + commercial across Central Texas markets
 */

import axios from "axios";
import fs from "fs";
import dotenv from "dotenv";
dotenv.config();

const GOOGLE_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
const OUTPUT_FILE = "./data/raw_leads.json";

const MARKETS = [
  { city: "Austin", state: "TX", lat: 30.2672, lng: -97.7431 },
  { city: "San Marcos", state: "TX", lat: 29.8827, lng: -97.9411 },
  { city: "Kyle", state: "TX", lat: 29.9891, lng: -97.8772 },
  { city: "Buda", state: "TX", lat: 30.0852, lng: -97.8403 },
  { city: "New Braunfels", state: "TX", lat: 29.7030, lng: -98.1245 },
  { city: "Seguin", state: "TX", lat: 29.5688, lng: -97.9647 },
  { city: "Round Rock", state: "TX", lat: 30.5083, lng: -97.6789 },
  { city: "Cedar Park", state: "TX", lat: 30.5052, lng: -97.8203 },
];

const SEARCH_QUERIES = [
  "property management company",
  "residential property management",
  "commercial property management",
  "apartment property management",
  "HOA management company",
  "multifamily property management",
  "real estate property management",
];

const RADIUS_METERS = 25000;

async function searchPlaces(query, lat, lng, city) {
  try {
    const url = "https://places.googleapis.com/v1/places:searchText";
    const response = await axios.post(url, {
      textQuery: `${query} in ${city} TX`,
      locationBias: {
        circle: {
          center: { latitude: lat, longitude: lng },
          radius: RADIUS_METERS,
        },
      },
      maxResultCount: 20,
    }, {
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.types,places.nationalPhoneNumber,places.websiteUri",
      },
    });

    return response.data.places || [];
  } catch (err) {
    const msg = err.response?.data?.error?.message || err.message;
    console.error(`  API error: ${msg}`);
    return [];
  }
}

function dedupe(leads) {
  const seen = new Set();
  return leads.filter((lead) => {
    if (seen.has(lead.place_id)) return false;
    seen.add(lead.place_id);
    return true;
  });
}

async function scrape() {
  console.log("=== Novara Lead Scraper — Sprint 1 ===");
  console.log(`Markets: ${MARKETS.map((m) => m.city).join(", ")}`);
  console.log(`Query types: ${SEARCH_QUERIES.length} (residential + commercial)`);
  console.log("");

  if (!GOOGLE_API_KEY) {
    console.error("ERROR: GOOGLE_MAPS_API_KEY not set in .env");
    process.exit(1);
  }

  fs.mkdirSync("./data", { recursive: true });

  let allLeads = [];

  for (const market of MARKETS) {
    console.log(`\nScraping ${market.city}, TX...`);

    for (const query of SEARCH_QUERIES) {
      process.stdout.write(`  • "${query}"... `);
      const results = await searchPlaces(query, market.lat, market.lng, market.city);
      console.log(`${results.length} results`);

      for (const place of results) {
        allLeads.push({
          place_id: place.id,
          name: place.displayName?.text || "Unknown",
          address: place.formattedAddress || "",
          rating: place.rating || null,
          review_count: place.userRatingCount || 0,
          types: place.types || [],
          market: market.city,
          query_source: query,
          phone: place.nationalPhoneNumber || null,
          website: place.websiteUri || null,
          details_fetched: true,
        });
      }

      await new Promise((r) => setTimeout(r, 200));
    }
  }

  allLeads = dedupe(allLeads);
  console.log(`\n${allLeads.length} unique leads found after dedup`);

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(allLeads, null, 2));
  console.log(`Saved ${allLeads.length} raw leads to ${OUTPUT_FILE}`);

  return allLeads;
}

export { scrape };

if (process.argv[1].endsWith("scraper.js")) {
  scrape().catch(console.error);
}
