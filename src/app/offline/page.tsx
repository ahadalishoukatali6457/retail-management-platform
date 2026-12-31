export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-bold">You are offline</h1>
      <p className="mt-3 text-slate-500">
        The store needs an internet connection for checkout. POS sales made offline
        stay queued on this device and sync when the connection returns.
      </p>
      <p className="mt-2 text-slate-500" dir="rtl" lang="ur">
        آپ آف لائن ہیں۔ کنکشن واپس آتے ہی آف لائن POS فروخت ہم آہنگ ہو جائے گی۔
      </p>
    </main>
  );
}
