// Nessuna schermata di accesso: l'app privata entra direttamente nella Home.
import { Redirect } from "expo-router";

export default function LoginScreen() {
  return <Redirect href="/" />;
}
