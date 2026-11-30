export async function readAuthResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("json")) {
    throw new Error(
      `The account API returned a non-JSON response (HTTP ${response.status}). Check that the latest Vercel deployment includes the API function.`
    );
  }
  return response.json();
}
