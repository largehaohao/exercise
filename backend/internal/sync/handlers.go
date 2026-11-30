package sync

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
)

const maxSyncBodyBytes = 10 << 20 // 10 MiB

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
	snap, err := h.store.GetRaw(userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load snapshot"})
		return
	}
	etag := fmt.Sprintf(`"%d"`, snap.UpdatedAt)
	c.Header("ETag", etag)
	if c.GetHeader("If-None-Match") == etag {
		c.Status(http.StatusNotModified)
		return
	}
	c.JSON(http.StatusOK, snap)
}

func (h *Handlers) Put(c *gin.Context) {
	userID := c.GetInt64("userID")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxSyncBodyBytes)
	var req putRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "snapshot payload too large"})
			return
		}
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
	c.Header("ETag", fmt.Sprintf(`"%d"`, snap.UpdatedAt))
	c.JSON(http.StatusOK, snap)
}
