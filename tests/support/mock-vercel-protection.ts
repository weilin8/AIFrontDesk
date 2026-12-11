const nativeFetch = globalThis.fetch;

globalThis.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
  if (url === "https://desk-preview.vercel.app/api/health" || url === "https://demo.desk.test/api/health") {
    return Promise.resolve(new Response(null, { status: 302, headers: { location: "https://vercel.com/sso-api?fixture=1" } }));
  }
  return nativeFetch(input, init);
};
