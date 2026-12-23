"use client"; // Error boundaries must be Client Components

// Shown if the app's outer layout itself fails, instead of a blank page. It renders its
// own document, so it is styled inline and follows the phone's light or dark mode.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, -apple-system, sans-serif",
          colorScheme: "light dark",
          textAlign: "center",
          padding: 24,
        }}
      >
        <title>Snap &amp; Track</title>
        <main style={{ maxWidth: 320 }}>
          <p style={{ fontSize: 20, fontWeight: 800, margin: "0 0 8px" }}>Something went wrong</p>
          <p style={{ fontSize: 14, opacity: 0.7, margin: "0 0 20px" }}>
            Your meals are safe. Try again, or reload.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              minHeight: 44,
              padding: "0 20px",
              borderRadius: 999,
              border: "1px solid #8884",
              background: "transparent",
              color: "inherit",
              fontWeight: 700,
              marginRight: 8,
            }}
          >
            Reload
          </button>
          <button
            onClick={() => retry()}
            style={{
              minHeight: 44,
              padding: "0 20px",
              borderRadius: 999,
              border: 0,
              background: "#f26b1d",
              color: "#fff",
              fontWeight: 700,
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
