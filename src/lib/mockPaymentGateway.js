export async function charge({ decline = false } = {}) {
  return { success: !decline };
}

export async function refund({ amountCents } = {}) {
  return { success: Number.isSafeInteger(amountCents) && amountCents >= 0, amountCents };
}
