export interface Recipient {
  emailAddress: {
    address: string;
    name?: string;
  };
}

export function toRecipients(addresses: string[]): Recipient[] {
  return addresses.map((addr) => {
    // "이름 <email>" 또는 "email" 형식 지원
    const match = addr.match(/^(.+?)\s*<(.+?)>$/);
    if (match) {
      return { emailAddress: { name: match[1].trim(), address: match[2].trim() } };
    }
    return { emailAddress: { address: addr.trim() } };
  });
}
