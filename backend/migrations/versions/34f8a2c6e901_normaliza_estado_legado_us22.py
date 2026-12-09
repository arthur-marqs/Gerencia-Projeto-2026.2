"""US22: normaliza o estado legado EM_PRODUCAO para EM_EXECUCAO.

A normalização altera somente a nomenclatura, sem criar horários de início
ou conclusão. Registros sem início continuam bloqueados pela US22.
"""
from alembic import op
import sqlalchemy as sa

revision = "34f8a2c6e901"
down_revision = "22a7c9e4b031"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE ordens_producao SET status = 'EM_EXECUCAO' WHERE status = 'EM_PRODUCAO'"))
    op.create_check_constraint(
        "ck_ordens_producao_estado_canonico", "ordens_producao",
        "status <> 'EM_PRODUCAO'",
    )


def downgrade() -> None:
    op.drop_constraint("ck_ordens_producao_estado_canonico", "ordens_producao", type_="check")
    # Não restaura o rótulo legado: não é possível distinguir os registros
    # anteriormente legados das ordens iniciadas com o estado canônico.
