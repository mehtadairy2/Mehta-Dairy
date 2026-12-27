import { Redirect } from 'expo-router';

// Standalone Admin Deliveries screen has been moved inside each Customer's page.
export default function AdminDeliveriesRedirect() {
  return <Redirect href="/(admin)/customers" />;
}
