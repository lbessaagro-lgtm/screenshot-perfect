import { buildTeamTree } from "@/lib/hierarchy";
import { TEAM_ROLE_LABELS } from "@/lib/team";

type StructureMember = {
  id: string;
  user_id: string;
  leader_member_id: string | null;
  level_id: string | null;
  display_name: string;
  title: string | null;
  role: string;
};

export function TeamStructure({
  members,
  levels,
}: {
  members: StructureMember[];
  levels: { id: string; name: string }[];
}) {
  const rows = buildTeamTree(members);
  return (
    <section className="pt-4" aria-labelledby="team-structure">
      <h2 id="team-structure" className="text-lg font-bold">
        Quem responde a quem
      </h2>
      {!members.some((member) => member.leader_member_id) ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Nenhuma liderança definida. Edite um vínculo para indicar a quem a pessoa responde.
        </p>
      ) : null}
      <ul className="mt-4 border-y">
        {rows.map(({ member, depth }) => {
          const level = levels.find((item) => item.id === member.level_id);
          return (
            <li
              key={member.id}
              className="border-b py-3 last:border-b-0"
              style={{ paddingLeft: `${Math.min(depth, 6) * 1.25}rem` }}
            >
              <div className={depth ? "border-l-2 border-primary pl-3" : undefined}>
                <p className="break-words font-semibold">
                  {member.display_name || member.title || "Integrante da equipe"}
                </p>
                <p className="break-words text-sm text-muted-foreground">
                  {[level?.name, TEAM_ROLE_LABELS[member.role], member.title]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
