import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createLoadProblems } from "../bootstrap/load-problems";
import { ToastProvider, useToast } from "../../shared/ui/toast-provider";
import { WorkspacePreferencesProvider } from "../../shared/ui/workspace-preferences";
import { LoadProblemToast } from "./LoadProblemToast";

const unreachable = "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.";

function Command() {
  const toast = useToast();
  return <button onClick={() => toast("Form A5 dikonfirmasi.")}>Konfirmasi</button>;
}

afterEach(cleanup);

it("keeps a failed reload on screen when the success of the command before it follows", () => {
  const problems = createLoadProblems();
  render(
    <WorkspacePreferencesProvider>
      <ToastProvider>
        <LoadProblemToast problems={problems} />
        <Command />
      </ToastProvider>
    </WorkspacePreferencesProvider>,
  );
  // The command was saved, the reload after it failed, then the page reports the success.
  act(() => problems.report(unreachable));
  fireEvent.click(screen.getByText("Konfirmasi"));
  expect(screen.getByRole("alert")).toHaveTextContent(unreachable);
  expect(screen.queryByRole("status")).toBeNull();

  fireEvent.click(within(screen.getByRole("alert")).getByLabelText("Tutup pemberitahuan"));
  fireEvent.click(screen.getByText("Konfirmasi"));
  expect(screen.getByRole("status")).toHaveTextContent("Form A5 dikonfirmasi.");
});
