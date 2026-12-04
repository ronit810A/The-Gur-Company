export const WISHLIST_STORAGE_KEY = "gurcompany-wishlist";
export const WISHLIST_UPDATED_EVENT = "gurcompany-wishlist-updated";
export const WISHLIST_CURRENT_ACCOUNT_KEY = "gurcompany-wishlist-current-account";

function getWishlistStorageKey(accountId) {
  const resolvedAccountId =
    accountId ||
    (typeof window !== "undefined"
      ? window.localStorage.getItem(WISHLIST_CURRENT_ACCOUNT_KEY)
      : null);
  return resolvedAccountId ? `${WISHLIST_STORAGE_KEY}:${resolvedAccountId}` : WISHLIST_STORAGE_KEY;
}

export function setCurrentWishlistAccount(accountId) {
  if (typeof window === "undefined") return;
  if (accountId) {
    window.localStorage.setItem(WISHLIST_CURRENT_ACCOUNT_KEY, accountId);
  } else {
    window.localStorage.removeItem(WISHLIST_CURRENT_ACCOUNT_KEY);
  }
}

function saveWishlistItems(items, accountId) {
  window.localStorage.setItem(getWishlistStorageKey(accountId), JSON.stringify(items));
  window.dispatchEvent(new Event(WISHLIST_UPDATED_EVENT));
  return items;
}

export function readWishlistItems(accountId) {
  const savedItems = window.localStorage.getItem(getWishlistStorageKey(accountId));

  if (!savedItems) {
    return [];
  }

  const items = JSON.parse(savedItems);

  if (!Array.isArray(items)) {
    throw new Error("Your saved wishlist data is not in the expected format.");
  }

  const isValidItem = (item) =>
    item &&
    (typeof item.id === "string" || typeof item.id === "number") &&
    typeof item.name === "string" &&
    (item.price === undefined || typeof item.price === "string" || typeof item.price === "number") &&
    (item.image === undefined || typeof item.image === "string");

  if (!items.every(isValidItem)) {
    throw new Error("Your saved wishlist contains an invalid item.");
  }

  return items;
}

export function removeWishlistItem(itemId, accountId) {
  const updatedItems = readWishlistItems(accountId).filter((item) => item.id !== itemId);
  return saveWishlistItems(updatedItems, accountId);
}

export function addWishlistItem(item, accountId) {
  const items = readWishlistItems(accountId);
  const alreadySaved = items.some((savedItem) => savedItem.id === item.id);
  const updatedItems = alreadySaved ? items : [...items, item];

  return saveWishlistItems(updatedItems, accountId);
}
