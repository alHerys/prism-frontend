import "./bank.css";
import { BankPageView } from "./BankPageView";
import { useBankPage } from "./useBankPage";
export function BankPage() {
  const model = useBankPage();
  return <BankPageView {...model} />;
}

// PROTOTYPE: the route shows the Bank Data OE prototype variants instead of the page.
export { BankPrototype as default } from "./prototype/BankPrototype";
