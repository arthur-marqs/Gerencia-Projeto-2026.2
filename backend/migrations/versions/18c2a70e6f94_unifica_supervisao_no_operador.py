"""Consolida as funções de supervisão no perfil OPERADOR da US18.

A revisão anterior já foi publicada; converte seus vínculos sem perder acessos.
"""
from alembic import op

revision = "18c2a70e6f94"
down_revision = "18a4d902b731"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        INSERT INTO usuario_perfil (id_usuario, id_perfil)
        SELECT vinculo.id_usuario, operador.id_perfil
        FROM usuario_perfil AS vinculo
        JOIN perfis AS supervisor ON supervisor.id_perfil = vinculo.id_perfil
        CROSS JOIN perfis AS operador
        WHERE supervisor.codigo = 'SUPERVISOR' AND operador.codigo = 'OPERADOR'
        ON CONFLICT DO NOTHING
    """)
    op.execute("""
        DELETE FROM usuario_perfil WHERE id_perfil IN (
            SELECT id_perfil FROM perfis WHERE codigo = 'SUPERVISOR'
        )
    """)
    op.execute("DELETE FROM perfis WHERE codigo = 'SUPERVISOR'")


def downgrade():
    # A consolidação não pode ser desfeita sem adivinhar os vínculos anteriores.
    # Preserva OPERADOR e não recria um perfil que não faz parte do produto.
    pass
