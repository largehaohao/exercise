package sync

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
)

type Handlers struct {
	store *Store
}

func NewHandlers(store *Store) *Handlers {
	return &Handlers{store: store}
}

type putRequest struct {
	UpdatedAt int64        `json:"updatedAt"`
	Data      TrainingData `json:"data"`
	Force     bool         `json:"force"`
}

func (h *Handlers) Get(c *gin.Context) {
	userID := c.GetInt64("userID")
	snap, err := h.store.Get(userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load snapshot"})
		return
	}
	c.JSON(http.StatusOK, snap)
}

func (h *Handlers) Put(c *gin.Context) {
	userID := c.GetInt64("userID")
	var req putRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}
	if req.UpdatedAt < 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "updatedAt is required"})
		return
	}
	snap, err := h.store.Put(userID, req.UpdatedAt, req.Data, req.Force)
	if errors.Is(err, ErrConflict) {
		c.JSON(http.StatusConflict, gin.H{
			"error":    "server snapshot is newer",
			"snapshot": snap,
		})
		return
	}
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, snap)
}
