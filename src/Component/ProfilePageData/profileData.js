import { readAuthResponse } from "../AuthPageData/authApi";

export const emptyProfile = {
  name: "",
  email: "",
  phone: "",
};

export async function readProfile() {
  const response = await fetch("/api/auth/profile");
  const result = await readAuthResponse(response);
  if (!response.ok) throw new Error(result.error || "Your profile could not be loaded.");
  return result.profile;
}

export async function saveProfile(profile) {
  const response = await fetch("/api/auth/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  const result = await readAuthResponse(response);
  if (!response.ok) throw new Error(result.error || "Your profile could not be saved.");
  return result.profile;
}
