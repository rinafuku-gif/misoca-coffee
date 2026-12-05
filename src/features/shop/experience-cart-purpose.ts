const key = "misoca-experience-cart-purpose-v1";
export type ExperienceCartPurpose = "self" | "gift";
type ReadStore = Pick<Storage, "getItem">;

export function readExperienceCartPurpose(storage: ReadStore, skuId: string): ExperienceCartPurpose | undefined {
  try {
    const raw = storage.getItem(key);
    if (raw === skuId + ":self") return "self";
    if (raw === skuId + ":gift") return "gift";
  } catch {
    // The regular checkout still lets the customer choose a recipient.
  }
}

export function saveExperienceCartPurpose(storage: Pick<Storage, "setItem">, skuId: string, purpose: ExperienceCartPurpose): void {
  try {
    storage.setItem(key, skuId + ":" + purpose);
  } catch {
    // Retain the existing URL hint when storage is unavailable.
  }
}

export function clearExperienceCartPurpose(storage: Pick<Storage, "setItem">): void {
  try {
    storage.setItem(key, "");
  } catch {
    // A later checkout only reads this hint when the ticket is in its cart.
  }
}
