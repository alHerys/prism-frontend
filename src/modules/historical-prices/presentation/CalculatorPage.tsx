import "./bank.css";
import { CalculatorView } from "./CalculatorView";
import { useCalculator } from "./useCalculator";

export function CalculatorPage() {
  const model = useCalculator();
  return <CalculatorView {...model} />;
}

export default CalculatorPage;
