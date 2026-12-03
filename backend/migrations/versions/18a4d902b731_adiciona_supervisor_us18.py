"""Disponibiliza consulta da programação ao Supervisor (US18)."""
from alembic import op

revision = "18a4d902b731"
down_revision = "8d17b4f2c306"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        INSERT INTO perfis (codigo, nome, descricao)
        VALUES ('SUPERVISOR', 'Supervisor', 'Consulta as sequências de produção aprovadas.')
        ON CONFLICT (codigo) DO NOTHING
    """)


def downgrade():
    op.execute("""
        DELETE FROM usuario_perfil WHERE id_perfil IN (
            SELECT id_perfil FROM perfis WHERE codigo = 'SUPERVISOR'
        )
    """)
    op.execute("DELETE FROM perfis WHERE codigo = 'SUPERVISOR'")
