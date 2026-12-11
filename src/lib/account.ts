export function newPasswordError(password: string, confirmation: string) {
  if (password.length < 8) return "A nova senha deve ter pelo menos 8 caracteres.";
  if (password !== confirmation) return "A confirmação não é igual à nova senha.";
  return null;
}

export function passwordChangeError(
  currentPassword: string,
  password: string,
  confirmation: string,
) {
  if (!currentPassword) return "Informe sua senha atual.";
  return newPasswordError(password, confirmation);
}
