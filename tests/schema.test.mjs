import test from "node:test";
import assert from "node:assert/strict";
import { formatAddress, getListingField, normalizeListing, validateListing } from "../src/lib/listing-schema.js";
import { getPlatform } from "../src/lib/platforms.js";
import { createFormData } from "../src/lib/platform-runner.js";

test("normalizes partial listing safely", () => {
  const listing = normalizeListing({ price: "$699,900", address: { street: "1 Main St", city: "Toronto", province: "ON", postalCode: "M1M 1M1" } });
  assert.equal(listing.price, 699900);
  assert.equal(listing.propertyType.subtype, "");
  assert.equal(formatAddress(listing.address), "1 Main St, Toronto ON M1M 1M1");
});

test("platform form data does not throw on missing optional fields", () => {
  const listing = normalizeListing({ price: 700000, address: { street: "1 Main St" }, description: "Example" });
  const data = createFormData(listing, getPlatform("apartments"));
  assert.equal(data.price, 700000);
  assert.equal(data.description, "Example");
});

test("required fields are reported", () => {
  const listing = normalizeListing({});
  assert.deepEqual(validateListing(listing, ["address", "price"]), ["address", "price"]);
});

test("nested field lookup is safe", () => {
  const listing = normalizeListing({ financials: { taxes: 1234 } });
  assert.equal(getListingField(listing, "financials.taxes"), 1234);
  assert.equal(getListingField(listing, "missing.path"), undefined);
});
