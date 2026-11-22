import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { transferableAbortController } from "node:util";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { useUnsavedReview } from "./useUnsavedReview";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Guard() {
  const { blocker } = useUnsavedReview(true);
  return (
    <>
      <Link to="?source=visible">Query</Link>
      <Link to="/other">Leave</Link>
      <output>{blocker.state}</output>
      {blocker.state === "blocked" && (
        <button onClick={() => blocker.reset()}>Continue review</button>
      )}
    </>
  );
}

it("allows search-only navigation, blocks pathname changes, and cleans its native leave guard", async () => {
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  const router = createMemoryRouter([{ path: "*", element: <Guard /> }], {
    initialEntries: ["/review"],
  });
  const view = render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByRole("link", { name: "Query" }));
  await waitFor(() => expect(router.state.location.search).toBe("?source=visible"));
  expect(screen.getByText("unblocked")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Leave" }));
  expect(await screen.findByText("blocked")).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/review");
  fireEvent.click(screen.getByRole("button", { name: "Continue review" }));
  expect(screen.getByText("unblocked")).toBeInTheDocument();
  const before = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(before);
  expect(before.defaultPrevented).toBe(true);
  view.unmount();
  const after = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
});

function UploadGuard() {
  const { blocker, release } = useUnsavedReview(false, { unconfirmed: true });
  return (
    <>
      <Link to="?source=visible">Query</Link>
      <Link to="/other">Leave</Link>
      <output>{blocker.state}</output>
      <button onClick={release}>Kept</button>
    </>
  );
}

it("stops leaving an unconfirmed upload until it is kept or discarded, without a native prompt", async () => {
  vi.stubGlobal("AbortController", transferableAbortController().constructor);
  const router = createMemoryRouter([{ path: "*", element: <UploadGuard /> }], {
    initialEntries: ["/review"],
  });
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByRole("link", { name: "Query" }));
  await waitFor(() => expect(router.state.location.search).toBe("?source=visible"));
  fireEvent.click(screen.getByRole("link", { name: "Leave" }));
  expect(await screen.findByText("blocked")).toBeInTheDocument();
  const before = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(before);
  expect(before.defaultPrevented).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Kept" }));
  await act(() => router.navigate("/other"));
  expect(router.state.location.pathname).toBe("/other");
});
