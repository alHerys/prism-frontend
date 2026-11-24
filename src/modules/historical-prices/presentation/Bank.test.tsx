import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it } from "vitest";
import { createTestSession } from "../../../infrastructure/local/testing/test-session";
import { createLocalRuntime } from "../../../infrastructure/local/runtime";
import { createTestApplication as createApplication } from "../../../testing/application";
import { ApplicationProviders } from "../../../app/providers/ApplicationProviders";
import BankPage from "./BankPage";
afterEach(cleanup);

it("offers Kalkulator OE and OE Workspace and opens the Pengadaan choice", async () => {
  const runtime = createLocalRuntime(true, true);
  createTestSession(true, false, runtime);
  render(
    <MemoryRouter initialEntries={["/bank"]}>
      <ApplicationProviders application={createApplication(runtime)}>
        <BankPage />
      </ApplicationProviders>
    </MemoryRouter>,
  );
  expect(screen.getByRole("button", { name: /Kalkulator OE/ })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Dokumen historis" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /OE Workspace/ }));
  expect(await screen.findByText(/Tambah pengadaan/)).toBeInTheDocument();
});
