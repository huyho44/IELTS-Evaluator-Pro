import RegisterForm from "../components/RegisterForm";
import AuthLayout from "../components/AuthLayout";
export default function RegisterPage() {
  return (
    <AuthLayout
      title="Create an account"
      register
    >
      <RegisterForm />
    </AuthLayout>
  );
}
