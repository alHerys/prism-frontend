// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createLoadProblems } from "./load-problems";

it("tells every listener, and keeps a problem reported before anyone listened for the first", () => {
  const problems = createLoadProblems();
  problems.report("Server PRISM tidak dapat dihubungi.");
  const first = vi.fn();
  const second = vi.fn();
  const stop = problems.onProblem(first);
  problems.onProblem(second);
  expect(first).toHaveBeenCalledExactlyOnceWith("Server PRISM tidak dapat dihubungi.");
  expect(second).not.toHaveBeenCalled();
  stop();
  problems.report("Lagi");
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledExactlyOnceWith("Lagi");
});
