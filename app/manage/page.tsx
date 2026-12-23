import { CreatePortfolioForm, RenamePortfolioForm } from "@/components/forms";
import { deletePortfolioAction } from "@/app/actions";
import { Crumbs, PageHeading } from "@/components/dashboard";
import { DeleteControl } from "@/components/delete-control";
import { getDashboard } from "@/lib/portfolio";

export default async function ManagePage() {
  const dashboard = await getDashboard();
  return (
    <>
      <Crumbs items={[{ href: "/", label: "Overall" }, { label: "Portfolio management" }]} />
      <PageHeading eyebrow="Create, rename, and delete portfolios." title="Portfolio management" />
      <section className="gw-panel gw-reveal">
        <div className="gw-panel-title">
          <h2>Portfolios</h2>
          <span>{dashboard.portfolios.length}</span>
        </div>
        {dashboard.portfolios.length ? (
          <div className="gw-manage-list">
            {dashboard.portfolios.map((portfolio) => (
              <div className="gw-manage-row" key={portfolio.id}>
                <RenamePortfolioForm id={portfolio.id} name={portfolio.name} />
                <DeleteControl
                  action={deletePortfolioAction}
                  label="Delete"
                  confirm={`Delete ${portfolio.name} and everything in it?`}
                  fields={{ portfolioId: portfolio.id }}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="gw-note">No portfolios yet.</p>
        )}
      </section>
      <div className="gw-section-gap">
        <CreatePortfolioForm />
      </div>
    </>
  );
}
