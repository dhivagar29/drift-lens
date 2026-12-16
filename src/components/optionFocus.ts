/** DOM id of a resource list option; global shortcuts use it to move focus. */
export const optionId = (address: string) => `resource:${address}`;

export function focusOption(address: string): void {
  document.getElementById(optionId(address))?.focus();
}
