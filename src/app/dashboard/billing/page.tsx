import BillingForm from "@/components/BillingForm"
import { getUserSubscriptionPlan } from "@/lib/stripe"
import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server"
import { redirect } from "next/navigation"
import { SUBSCRIPTIONS_ENABLED } from "@/config/features"

const Page = async () => {
    // TEMPORARILY DISABLED: Subscription functionality retained for future use.
    if (!SUBSCRIPTIONS_ENABLED) redirect('/support')

    const { getUser } = getKindeServerSession()
    if (!(await getUser())?.id) redirect("/auth-callback?origin=dashboard/billing")

    const subscriptionPlan = await getUserSubscriptionPlan()

    return <BillingForm subscriptionPlan={subscriptionPlan} />
}

export default Page