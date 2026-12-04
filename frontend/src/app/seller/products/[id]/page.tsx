import { ProductForm } from "@/features/seller/product-form";

interface EditProductPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditSellerProductPage({ params }: EditProductPageProps) {
  const { id } = await params;
  return <ProductForm productId={id} />;
}
