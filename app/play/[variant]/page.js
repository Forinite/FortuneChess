import { notFound } from "next/navigation";
import { VARIANTS, getVariant } from "../../../variants";

export function generateStaticParams() {
  return VARIANTS.map((v) => ({ variant: v.id }));
}

export function generateMetadata({ params }) {
  const v = getVariant(params.variant);
  return { title: v ? `${v.name} — Stockfish Chess` : "Not found" };
}

export default function PlayPage({ params }) {
  const variant = getVariant(params.variant);
  if (!variant) notFound();
  const { Component } = variant;
  return <Component {...(variant.props ?? {})} />;
}
